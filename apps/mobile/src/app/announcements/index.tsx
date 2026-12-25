import { RefreshControl, ScrollView, StyleSheet } from "react-native";

import { Screen } from "../../components";
import { AnnouncementListSection } from "../../features/announcements/AnnouncementListSection";
import { useAnnouncementList } from "../../features/announcements/use-announcement-list";
import { spacing } from "../../theme";
import { usePullToRefresh } from "../../lib/use-pull-to-refresh";

/**
 * Announcements (the web's `/announcements`): every public announcement,
 * pinned first then newest, a page of the server's at a time with a row at
 * the end that reads the next. Members-only announcements stay on the web.
 */
export default function AnnouncementList() {
  const announcements = useAnnouncementList(true);
  const pullToRefresh = usePullToRefresh(announcements.reload);

  return (
    <Screen edges={[]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl {...pullToRefresh} />}
      >
        <AnnouncementListSection announcements={announcements} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
  },
});
