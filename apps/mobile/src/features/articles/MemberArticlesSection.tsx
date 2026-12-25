import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { StyleProp, ViewStyle } from "react-native";

import { ListRow, ListSection } from "../../components";
import { MemberArticleRow } from "./ArticleRow";
import type { MemberArticlesState } from "./use-member-articles";

/** How many articles the profile itself lists; the rest are a screen away. */
export const PROFILE_ARTICLES_SHOWN = 3;

/**
 * The member articles on a member's profile: the newest three, and "See
 * all" when there are more, which opens them on a screen of their own
 * (`/members/[username]/articles`). The only way to a member article from
 * inside the app besides a link, as on the web, where the articles list
 * holds the operator's only.
 *
 * Like the games section beside it, it draws nothing until the articles are
 * there, and nothing at all for a member without any or when they could
 * not be read: the profile is complete without them. Most members have
 * none, so no skeleton holds a place for a section that will usually not
 * come; it sits after the games, at the end, where arriving late moves
 * nothing.
 */
export function MemberArticlesSection({
  username,
  state,
  style,
}: {
  username: string;
  state: MemberArticlesState;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  if (state.status !== "loaded" || state.articles.length === 0) return null;

  return (
    <ListSection title={t("articles.memberSection")} style={style}>
      {state.articles.slice(0, PROFILE_ARTICLES_SHOWN).map((article) => (
        <MemberArticleRow key={article.slug} article={article} />
      ))}
      {state.hasMore || state.articles.length > PROFILE_ARTICLES_SHOWN ? (
        <ListRow
          key="all"
          title={t("articles.memberSeeAll")}
          onPress={() =>
            router.push({
              pathname: "/members/[username]/articles",
              params: { username },
            })
          }
          testID="member-profile-articles-all"
        />
      ) : null}
    </ListSection>
  );
}
