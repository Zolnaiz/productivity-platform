import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  BadGatewayException,
  UnauthorizedException,
} from '@nestjs/common';

/**
 * Every failure this API can report to a client, as a stable identifier.
 *
 * The client picks the wording. The API only says which failure happened, so a
 * Mongolian browser and an English one can describe the same 401 differently
 * without the server knowing anything about either language.
 *
 * These strings are part of the API contract: rename one and every client that
 * matched on it stops recognising the error. Add new codes freely; change an
 * existing one only alongside the clients that read it.
 */
export const ErrorCode = {
  AuthInvalidCredentials: 'AUTH_INVALID_CREDENTIALS',
  AuthAccountInactive: 'AUTH_ACCOUNT_INACTIVE',
  AuthEmailTaken: 'AUTH_EMAIL_TAKEN',
  AuthUserNotFound: 'AUTH_USER_NOT_FOUND',
  AuthSessionExpired: 'AUTH_SESSION_EXPIRED',
  AuthTokenInvalid: 'AUTH_TOKEN_INVALID',
  AuthTokenMissing: 'AUTH_TOKEN_MISSING',
  AuthOrganizationRequired: 'AUTH_ORGANIZATION_REQUIRED',
  AuthOrganizationTaken: 'AUTH_ORGANIZATION_TAKEN',
  /** The operator closed this organization (src/cli/organizations.ts); its data is kept. */
  AuthOrganizationSuspended: 'AUTH_ORGANIZATION_SUSPENDED',
  AccessDenied: 'ACCESS_DENIED',
  InvitationInvalid: 'INVITATION_INVALID',
  InvitationExpired: 'INVITATION_EXPIRED',
  InvitationUsed: 'INVITATION_USED',
  /** Self-registration is switched off (ALLOW_REGISTRATION=false): join by invitation. */
  RegistrationClosed: 'REGISTRATION_CLOSED',
  PasswordResetInvalid: 'PASSWORD_RESET_INVALID',
  EmailConfirmationInvalid: 'EMAIL_CONFIRMATION_INVALID',
  AuthCurrentPasswordWrong: 'AUTH_CURRENT_PASSWORD_WRONG',
  ResourceNotFound: 'RESOURCE_NOT_FOUND',
  ValidationFailed: 'VALIDATION_FAILED',
  UnsupportedFileType: 'UNSUPPORTED_FILE_TYPE',
  FileTooLarge: 'FILE_TOO_LARGE',
  MetricsDisabled: 'METRICS_DISABLED',
  ReportMonthNotEnded: 'REPORT_MONTH_NOT_ENDED',
  RegisterChanged: 'REGISTER_CHANGED',
  RequestInProgress: 'REQUEST_IN_PROGRESS',
  FixNotDone: 'FIX_NOT_DONE',
  SurveyRoundClosed: 'SURVEY_ROUND_CLOSED',
  SurveyRoundOpen: 'SURVEY_ROUND_OPEN',
  DeliverableLocked: 'DELIVERABLE_LOCKED',
  DeliverableState: 'DELIVERABLE_STATE',
  DeliverableNoFiles: 'DELIVERABLE_NO_FILES',
  SelfReview: 'SELF_REVIEW',
  ApprovalRequired: 'APPROVAL_REQUIRED',
  PlanChanged: 'PLAN_CHANGED',
  StepDependency: 'STEP_DEPENDENCY',
  DirectiveState: 'DIRECTIVE_STATE',
  AssignmentOverLimit: 'ASSIGNMENT_OVER_LIMIT',
  RequestState: 'REQUEST_STATE',
  NoApprover: 'NO_APPROVER',
  NotEnoughCredits: 'NOT_ENOUGH_CREDITS',
  LeaveOverlap: 'LEAVE_OVERLAP',
  EditConflict: 'EDIT_CONFLICT',
  IdempotencyKeyReused: 'IDEMPOTENCY_KEY_REUSED',
  AiNotConfigured: 'AI_NOT_CONFIGURED',
  AiFailed: 'AI_FAILED',
  QuestionsUnanswered: 'QUESTIONS_UNANSWERED',
  ChecklistNotScored: 'CHECKLIST_NOT_SCORED',
  TooManyRequests: 'TOO_MANY_REQUESTS',
  InternalError: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

type HttpExceptionConstructor = new (body: Record<string, unknown>) => HttpException;

/** Nest has no class of its own for 429. */
class TooManyRequestsException extends HttpException {
  constructor(body: Record<string, unknown>) {
    super(body, HttpStatus.TOO_MANY_REQUESTS);
  }
}

interface ErrorDefinition {
  /** Decides the HTTP status; Nest derives it from the class. */
  readonly exception: HttpExceptionConstructor;
  /**
   * English fallback, for clients that do not recognise the code and for logs.
   * Never the primary channel — `errorCode` is.
   */
  readonly message: string;
}

const definitions: Record<ErrorCode, ErrorDefinition> = {
  [ErrorCode.AuthInvalidCredentials]: {
    exception: UnauthorizedException,
    message: 'Invalid email or password',
  },
  [ErrorCode.AuthAccountInactive]: {
    exception: ForbiddenException,
    message: 'This account is inactive',
  },
  [ErrorCode.AuthEmailTaken]: {
    exception: ConflictException,
    message: 'This email is already registered',
  },
  [ErrorCode.AuthUserNotFound]: {
    exception: UnauthorizedException,
    message: 'User not found',
  },
  [ErrorCode.AuthSessionExpired]: {
    exception: UnauthorizedException,
    message: 'Session expired, sign in again',
  },
  [ErrorCode.AuthTokenInvalid]: {
    exception: UnauthorizedException,
    message: 'Invalid or expired token',
  },
  [ErrorCode.AuthTokenMissing]: {
    exception: UnauthorizedException,
    message: 'Authorization token is required',
  },
  [ErrorCode.AuthOrganizationRequired]: {
    exception: UnauthorizedException,
    message: 'Organization context is required',
  },
  [ErrorCode.AuthOrganizationTaken]: {
    exception: ConflictException,
    message: 'An organization with this name already exists',
  },
  [ErrorCode.AuthOrganizationSuspended]: {
    exception: ForbiddenException,
    message: 'This organization is suspended',
  },
  [ErrorCode.AccessDenied]: {
    exception: ForbiddenException,
    message: 'You do not have access to this resource',
  },
  [ErrorCode.InvitationInvalid]: {
    exception: NotFoundException,
    message: 'This invitation link is not valid',
  },
  [ErrorCode.InvitationExpired]: {
    exception: ConflictException,
    message: 'This invitation has expired',
  },
  [ErrorCode.InvitationUsed]: {
    exception: ConflictException,
    message: 'This invitation has already been used',
  },
  [ErrorCode.RegistrationClosed]: {
    exception: ForbiddenException,
    message: 'Registration is closed. Ask your administrator for an invitation',
  },
  // One code for a wrong, expired and already-used token: telling them apart
  // would tell an attacker which guesses were once real.
  [ErrorCode.PasswordResetInvalid]: {
    exception: BadRequestException,
    message: 'This password reset link is not valid or has expired',
  },
  [ErrorCode.EmailConfirmationInvalid]: {
    exception: BadRequestException,
    message: 'This confirmation link is not valid or has expired',
  },
  // 400 rather than 401: the caller is signed in, and a 401 makes the client
  // try to refresh a session that is perfectly good.
  [ErrorCode.AuthCurrentPasswordWrong]: {
    exception: BadRequestException,
    message: 'The current password is incorrect',
  },
  [ErrorCode.ResourceNotFound]: {
    exception: NotFoundException,
    message: 'The requested record was not found',
  },
  [ErrorCode.ValidationFailed]: {
    exception: BadRequestException,
    message: 'The submitted data is not valid',
  },
  [ErrorCode.UnsupportedFileType]: {
    exception: BadRequestException,
    message: 'Only photographs and PDF files can be attached',
  },
  [ErrorCode.FileTooLarge]: {
    exception: BadRequestException,
    message: 'The file is too large to attach',
  },
  [ErrorCode.MetricsDisabled]: {
    exception: NotFoundException,
    message: 'Metrics endpoint is disabled',
  },
  [ErrorCode.ReportMonthNotEnded]: {
    exception: ConflictException,
    message: 'A month can be closed only after it has ended',
  },
  [ErrorCode.RegisterChanged]: {
    exception: ConflictException,
    message: 'The register was changed by somebody else since it was read',
  },
  [ErrorCode.FixNotDone]: {
    exception: ConflictException,
    message: 'Only a finished fix raised by an audit can be signed off',
  },
  [ErrorCode.SurveyRoundClosed]: {
    exception: ConflictException,
    message: 'This questionnaire is closed and takes no more answers',
  },
  [ErrorCode.DeliverableLocked]: {
    exception: ConflictException,
    message: 'The documents are under review or approved and cannot change',
  },
  [ErrorCode.DeliverableState]: {
    exception: ConflictException,
    message: 'The documents are not in a state this step applies to',
  },
  [ErrorCode.DeliverableNoFiles]: {
    exception: ConflictException,
    message: 'Add at least one document before sending it for review',
  },
  [ErrorCode.SelfReview]: {
    exception: ForbiddenException,
    message: 'Nobody approves or returns their own work',
  },
  [ErrorCode.ApprovalRequired]: {
    exception: ConflictException,
    message: 'In this project a step is finished by approving its documents',
  },
  [ErrorCode.PlanChanged]: {
    exception: ConflictException,
    message: 'The plan has changed since it was loaded; reload it and try again',
  },
  [ErrorCode.RequestState]: {
    exception: ConflictException,
    message: 'The request has already been decided or taken back',
  },
  [ErrorCode.EditConflict]: {
    exception: ConflictException,
    message: 'Somebody else changed this since it was read',
  },
  [ErrorCode.LeaveOverlap]: {
    exception: ConflictException,
    message: 'This person is already on leave on some of these days',
  },
  [ErrorCode.NotEnoughCredits]: {
    exception: ConflictException,
    message: 'There are not enough credits for this',
  },
  [ErrorCode.NoApprover]: {
    exception: ConflictException,
    message: 'Nobody in the organisation can decide this request',
  },
  [ErrorCode.AssignmentOverLimit]: {
    exception: ConflictException,
    message: 'This person is past the organisation’s limit for open work; give it to somebody else or ask an administrator',
  },
  [ErrorCode.DirectiveState]: {
    exception: ConflictException,
    message: 'The directive is not in a state this step applies to',
  },
  [ErrorCode.StepDependency]: {
    exception: BadRequestException,
    message: 'A step can wait only for another step of the same project, and never in a loop',
  },
  [ErrorCode.SurveyRoundOpen]: {
    exception: ConflictException,
    message: 'A questionnaire is already open; close it before opening another',
  },
  [ErrorCode.RequestInProgress]: {
    exception: ConflictException,
    message: 'The same request is still being handled; try again in a moment',
  },
  [ErrorCode.IdempotencyKeyReused]: {
    exception: ConflictException,
    message: 'This Idempotency-Key was already used for a different request',
  },
  [ErrorCode.AiNotConfigured]: {
    exception: ServiceUnavailableException,
    message: 'AI drafting is not set up on this server',
  },
  [ErrorCode.AiFailed]: {
    exception: BadGatewayException,
    message: 'The AI service could not write a draft',
  },
  [ErrorCode.QuestionsUnanswered]: {
    exception: BadRequestException,
    message: 'Answer every question before sending',
  },
  [ErrorCode.ChecklistNotScored]: {
    exception: BadRequestException,
    message: 'A checklist needs at least one question answered with a score or a yes or no',
  },
  [ErrorCode.TooManyRequests]: {
    exception: TooManyRequestsException,
    message: 'Too many requests; wait a minute and try again',
  },
  [ErrorCode.InternalError]: {
    exception: InternalServerErrorException,
    message: 'Internal server error',
  },
};

/**
 * Builds the exception for a code.
 *
 * Returns the concrete Nest exception class rather than one shared subclass, so
 * the status stays where Nest expects it and `instanceof UnauthorizedException`
 * keeps working in guards and tests.
 *
 * `details` appends to the English fallback only — a record name, a field. The
 * code is what the client translates, so anything in `details` must be data
 * (a name, an id), never a sentence the user is expected to read.
 */
export const apiError = (code: ErrorCode, details?: string): HttpException => {
  const definition = definitions[code];
  const message = details ? `${definition.message}: ${details}` : definition.message;

  return new definition.exception({ message, errorCode: code });
};

/** The English fallback for a code, for tests and logs. */
export const errorMessageFor = (code: ErrorCode): string => definitions[code].message;
