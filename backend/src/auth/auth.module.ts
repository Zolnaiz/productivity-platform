/**
 * Authentication module: JWT strategy, AuthService, invitations. Users and organisations services are provided
 * here too because registration creates both in one step.
 */
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { JwtStrategy } from './strategies/jwt.strategy';
import { DatabaseModule } from '../shared/database/database.module';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { Organization } from '../organizations/entities/organization.entity';
import { OrganizationsService } from '../organizations/organizations.service';
import { Department } from '../operations/entities/department.entity';
import { Invitation } from './entities/invitation.entity';
import { InvitationsController } from './invitations.controller';
import { InvitationsService } from './invitations.service';

@Module({
  imports: [
    DatabaseModule,
    TypeOrmModule.forFeature([User, Organization, Invitation, Department]),
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: configService.get<string>('JWT_EXPIRES_IN', '1h') as any,
        },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController, InvitationsController],
  providers: [PermissionsGuard, AuthService, InvitationsService, UsersService, OrganizationsService, JwtStrategy],
  // JwtModule too: the request limits, counted per person, read whose token a request carries (app.module.ts).
  exports: [AuthService, InvitationsService, JwtModule],
})
export class AuthModule {}
