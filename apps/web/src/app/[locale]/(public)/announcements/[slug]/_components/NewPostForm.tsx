import { BasePostForm } from '@/app/[locale]/(public)/topics/_components/BasePostForm';

import { createAnnouncementPostForImageAttach } from '../_actions/createAnnouncementPostForImageAttach';
import { createAnnouncementPostWithAttachment } from '../_actions/createAnnouncementPostWithAttachment';
import { createAnnouncementPostWithFenAttachment } from '../_actions/createAnnouncementPostWithFenAttachment';

type Props = {
  locale: string;
  slug: string;
};

export function NewPostForm({ locale, slug }: Props) {
  const pgn = createAnnouncementPostWithAttachment.bind(null, locale, slug);
  const fen = createAnnouncementPostWithFenAttachment.bind(null, locale, slug);
  const image = createAnnouncementPostForImageAttach.bind(null, locale, slug);

  return (
    <BasePostForm
      attachmentActions={{ pgn, fen, image }}
      translationNamespace="topics.announcement.newPostForm"
      contentRequired
      enableSpoilerToggle={false}
    />
  );
}
