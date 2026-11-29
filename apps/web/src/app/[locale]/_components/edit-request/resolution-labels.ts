type ConfirmLabels = {
  title: string;
  message: string;
  confirmText: string;
};

/** The copy `EditRequestResolutionControls` renders on its buttons and modals. */
export type ResolutionLabels = {
  accept: string;
  reject: string;
  withdraw: string;
  cancel: string;
  acceptConfirm: ConfirmLabels;
  rejectConfirm: ConfirmLabels;
  withdrawConfirm: ConfirmLabels;
};

/**
 * The `actions.*` keys every edit-request namespace carries
 * (`chunks.editRequests`, `practice.positionEditRequests`).
 */
export type ResolutionLabelKey =
  | 'accept'
  | 'reject'
  | 'withdraw'
  | 'cancel'
  | 'acceptConfirmTitle'
  | 'acceptConfirmMessage'
  | 'rejectConfirmTitle'
  | 'rejectConfirmMessage'
  | 'withdrawConfirmTitle'
  | 'withdrawConfirmMessage';

/**
 * Builds the resolution controls' labels from a surface's `actions.*` keys.
 * `action` looks one key up in the caller's namespace. Each confirm button
 * repeats its action's label. `acceptMessage` replaces the accept
 * confirmation's body when the surface has more to say than the plain
 * message (chunks append a warning about existing references).
 */
export function buildResolutionLabels(
  action: (key: ResolutionLabelKey) => string,
  { acceptMessage }: { acceptMessage?: string } = {}
): ResolutionLabels {
  return {
    accept: action('accept'),
    reject: action('reject'),
    withdraw: action('withdraw'),
    cancel: action('cancel'),
    acceptConfirm: {
      title: action('acceptConfirmTitle'),
      message: acceptMessage ?? action('acceptConfirmMessage'),
      confirmText: action('accept'),
    },
    rejectConfirm: {
      title: action('rejectConfirmTitle'),
      message: action('rejectConfirmMessage'),
      confirmText: action('reject'),
    },
    withdrawConfirm: {
      title: action('withdrawConfirmTitle'),
      message: action('withdrawConfirmMessage'),
      confirmText: action('withdraw'),
    },
  };
}
