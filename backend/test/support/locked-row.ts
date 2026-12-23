/**
 * A repository mock that `changeOne` can run on (src/shared/concurrency/change-one.ts).
 *
 * The change happens in a transaction, on a repository the transaction hands out, and reads its row again by id. Here
 * the transaction hands back the same mock, so a test still sees every `findOne` and `save` in one place; a test that
 * says what the plans are with `find` alone gets the plan it names. That the row is really locked is shown on
 * PostgreSQL, in the use-case tests (UC-05).
 */
export const withLockedRow = <Mock extends { find: jest.Mock; findOne: jest.Mock }>(repository: Mock) => {
  repository.findOne.mockImplementation(async (options?: { where?: { id?: string } }) => {
    const rows = ((await repository.find.getMockImplementation()?.()) ?? []) as { id?: string }[];
    return rows.find((row) => row.id === options?.where?.id) ?? null;
  });

  return Object.assign(repository, {
    manager: {
      transaction: jest.fn(async (work: (manager: unknown) => unknown) => work({ getRepository: () => repository })),
    },
  });
};
