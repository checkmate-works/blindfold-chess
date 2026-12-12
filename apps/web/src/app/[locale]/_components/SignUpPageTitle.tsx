type Props = {
  /** The sign-up title (`signUp.title`). */
  title: string;
  /** The "free" badge beside it (`signUp.freeBadge`). */
  badge: string;
};

/**
 * The page title shared by every step of the email sign-up: the form, "check
 * your email", the email link's landing page and the username setup. Each
 * step names itself in a `SectionTitle` below, so the H1 stays the same and
 * the visitor sees one flow rather than unrelated pages.
 */
export function SignUpPageTitle({ title, badge }: Props) {
  return (
    <>
      {title}
      <span className="ml-2 inline-flex items-center rounded-full bg-success/10 px-2.5 py-0.5 text-xs font-semibold text-success align-middle">
        {badge}
      </span>
    </>
  );
}
