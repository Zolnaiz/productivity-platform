/**
 * Users module.
 */
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { User } from './entities/user.entity';
import { AssignmentHistory } from '../operations/entities/assignment-history.entity';
import { DatabaseModule } from '../shared/database/database.module';
import { PermissionsGuard } from '../shared/guards/permissions.guard';

@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([User, AssignmentHistory])],
  controllers: [UsersController],
  providers: [UsersService, PermissionsGuard],
  exports: [UsersService],
})
export class UsersModule {}