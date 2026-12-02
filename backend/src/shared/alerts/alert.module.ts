import { Global, Module } from '@nestjs/common';
import { AlertService } from './alert.service';

/**
 * One alert sender for the whole backend: the exception filter, main.ts's crash handlers and anything else that
 * must tell the operator. Global, and one instance, so the 15-minute throttle is shared by every caller.
 */
@Global()
@Module({
  providers: [AlertService],
  exports: [AlertService],
})
export class AlertModule {}
