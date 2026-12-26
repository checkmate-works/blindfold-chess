import type { Href } from "expo-router";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { RankJourney } from "@blindfold-chess/features/dojo-journey";

import { openWebPage } from "../../lib/web-pages";
import { BeltButton } from "./BeltButton";
import { nextStepOf } from "./next-step";

/**
 * The dojo's one button, on the next goal's card under its stages: straight
 * into the first thing of the rank not done yet (`nextStepOf`), worded as
 * what it is ("Continue the guide", "Try Square Colors").
 *
 * The stage cells over it open a stage's whole list, for a player who wants
 * to choose; this is for one who wants to go on. Nothing is drawn when every
 * step is done but the rank is not granted yet (the server has not recorded
 * it): there is no next step then.
 */
export function NextStepButton({ journey }: { readonly journey: RankJourney }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const step = nextStepOf(journey, t);
  if (!step) return null;
  const { target } = step;

  return (
    <BeltButton
      slug={journey.rank}
      title={step.label}
      icon={step.icon}
      testID="dojo-next-step"
      onPress={() =>
        target.kind === "practice"
          ? router.push(target.pathname as Href)
          : openWebPage(target.path, i18n.language)
      }
    />
  );
}
