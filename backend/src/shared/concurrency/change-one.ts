/**
 * Changing a row that several people write at once.
 *
 * Some rows hold everybody's entries in one JSON value: a floor plan with its red tags, cleaning dates and scores, the
 * organization's 5S register. A change reads the row and writes all of it back, so two at the same moment each wrote
 * what they had read, and only the last was left - of eight people tagging on one 5S walk, five tags were gone.
 */
import { FindOptionsWhere, ObjectLiteral, Repository } from 'typeorm';

/**
 * Changes one row, with nobody else changing it between the read and the write: the second change waits for the first
 * and then reads what it left. Null when there is no such row.
 *
 * `change` edits the row in place; returning false says there was nothing to save. It is not async on purpose: awaiting
 * another query here would hold the row, and a connection, while waiting for a second connection.
 */
export const changeOne = <Row extends ObjectLiteral>(
  repository: Repository<Row>,
  where: FindOptionsWhere<Row>,
  change: (row: Row) => boolean | void,
): Promise<Row | null> =>
  repository.manager.transaction(async (manager) => {
    const rows = manager.getRepository<Row>(repository.target);
    const row = await rows.findOne({ where, lock: { mode: 'pessimistic_write' } });
    if (!row) return null;

    return change(row) === false ? row : rows.save(row);
  });
