/** The link an invited person opens (AcceptInvitationPage). Its token is given out once, when the invitation is made. */
export const invitationLink = (token: string) => `${window.location.origin}/accept-invitation?token=${encodeURIComponent(token)}`;
