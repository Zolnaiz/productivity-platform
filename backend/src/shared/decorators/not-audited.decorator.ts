/**
 * @NotAudited(): keeps a POST that changes nothing in the organization (a telemetry report) out of its audit log.
 * Read by AuditLogInterceptor.
 */
import { SetMetadata } from '@nestjs/common';

export const NOT_AUDITED = 'notAudited';
export const NotAudited = () => SetMetadata(NOT_AUDITED, true);
