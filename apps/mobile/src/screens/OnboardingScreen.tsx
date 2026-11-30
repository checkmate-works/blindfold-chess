import React, { useRef, useEffect } from "react";
import {
  StyleSheet,
  View,
  ScrollView,
  type ScrollViewInstance,
  TouchableOpacity,
  Pressable,
  Text,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BottomBar } from "../components";
import { useTranslation } from "react-i18next";
import { useOnboardingChat } from "../features/onboarding/hooks/useOnboardingChat";
import { ChatBubble } from "../features/onboarding/components/ChatBubble";
import { ChoiceCards } from "../features/onboarding/components/ChoiceCards";
import { TypingIndicator } from "../features/onboarding/components/TypingIndicator";
import type {
  OnboardingDestination,
  ScriptChoice,
} from "../features/onboarding/data/script";
import { controlSize, fontWeight, useTheme } from "../theme";

/** The chat's padding on each side; the answer cards fill the rest. */
const CHAT_PADDING = 16;

interface OnboardingScreenProps {
  /** `null` when the player skipped; otherwise where the chat sends them. */
  onComplete: (destination: OnboardingDestination | null) => void;
}

/**
 * The first-launch chat with the mentor: a one-line greeting, then what to
 * start with (a game, a practice, the first guide) and which one, answered
 * on cards in the chat, then a line on how it works and a button into it.
 * Skippable from the top right.
 *
 * Every answer is a card in the chat itself, right under the question, so
 * the positions and practices can be chosen from their pictures and the
 * player always answers in the same place; the bottom bar appears only for
 * the final start button and "choose something else" under it. A card that
 * carries a destination of its own ends the chat immediately; all current
 * choices instead lead to a confirmation step, including browsing practices.
 */
export const OnboardingScreen = ({ onComplete }: OnboardingScreenProps) => {
  const { messages, isThinking, waitingFor, handleChoice, goBack, canGoBack } =
    useOnboardingChat();
  const messagePositions = useRef<Record<string, number>>({});
  const scrollViewRef = useRef<ScrollViewInstance>(null);
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { colors } = useTheme();
  const { t } = useTranslation();

  const hasBar = waitingFor?.type === "finish";
  const chatWidth = windowWidth - insets.left - insets.right - 2 * CHAT_PADDING;

  // Reveal the latest question from its beginning, not the bottom of a
  // long card list. The remaining choices stay reachable by scrolling.
  useEffect(() => {
    const timer = setTimeout(() => {
      scrollViewRef.current?.scrollTo({
        y: messagePositions.current[messages.at(-1)?.id ?? ""] ?? 0,
        animated: true,
      });
    }, 100);
    return () => clearTimeout(timer);
  }, [messages, isThinking, waitingFor]);

  const onChoice = (choice: ScriptChoice) => {
    if ("destination" in choice) {
      onComplete(choice.destination);
    } else {
      handleChoice(choice, t(choice.labelKey));
    }
  };

  return (
    <View
      style={[
        styles.safeArea,
        {
          backgroundColor: colors.page,
          paddingTop: insets.top,
          // The finish bar pads the home indicator itself (BottomBar);
          // while the mentor is talking or the cards are up, there is no
          // bar to do it.
          paddingBottom: hasBar ? 0 : insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <View style={styles.headerRow}>
        {canGoBack && (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={goBack}
            style={styles.skipButton}
          >
            <Text style={[styles.skipText, { color: colors.primary }]}>
              {t("onboarding.back")}
            </Text>
          </TouchableOpacity>
        )}
        <Text
          accessibilityRole="header"
          style={[styles.heading, { color: colors.foreground }]}
        >
          {t(hasBar ? "onboarding.readyTitle" : "onboarding.chooseTitle")}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => onComplete(null)}
          style={styles.skipButton}
        >
          <Text style={[styles.skipText, { color: colors.mutedForeground }]}>
            {t("onboarding.skip")}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.container}>
        <ScrollView
          ref={scrollViewRef}
          style={styles.chatArea}
          contentContainerStyle={styles.chatContent}
          // Re-anchor when the cards finish laying out.
          onContentSizeChange={() =>
            scrollViewRef.current?.scrollTo({
              y: messagePositions.current[messages.at(-1)?.id ?? ""] ?? 0,
              animated: true,
            })
          }
        >
          {messages.map((msg) => (
            <View
              key={msg.id}
              onLayout={(event) => {
                messagePositions.current[msg.id] = event.nativeEvent.layout.y;
              }}
            >
              <ChatBubble
                text={msg.text}
                isSystem={msg.isSystem}
                visual={msg.visual}
              />
            </View>
          ))}
          {isThinking && <TypingIndicator />}
          {waitingFor?.type === "question" && (
            <ChoiceCards
              choices={waitingFor.choices}
              width={chatWidth}
              onSelect={onChoice}
            />
          )}
        </ScrollView>

        {waitingFor?.type === "finish" && (
          <BottomBar style={styles.inputArea}>
            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.ctaButton, { backgroundColor: colors.primary }]}
              onPress={() => onComplete(waitingFor.destination)}
            >
              <Text
                style={[
                  styles.ctaButtonText,
                  { color: colors.primaryForeground },
                ]}
              >
                {t(waitingFor.ctaKey)}
              </Text>
            </TouchableOpacity>
            <Pressable
              accessibilityRole="button"
              testID="onboarding-choose-again"
              onPress={goBack}
              style={({ pressed }) => [
                styles.chooseAgain,
                pressed && { backgroundColor: colors.muted },
              ]}
            >
              <Text
                style={[
                  styles.chooseAgainText,
                  { color: colors.mutedForeground },
                ]}
              >
                {t("onboarding.changeChoice")}
              </Text>
            </Pressable>
          </BottomBar>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  skipButton: {
    minHeight: 44,
    paddingHorizontal: 8,
    justifyContent: "center",
  },
  heading: { flex: 1, fontSize: 16, fontWeight: fontWeight.semibold },
  skipText: {
    fontSize: 15,
  },
  container: {
    flex: 1,
  },
  chatArea: {
    flex: 1,
  },
  chatContent: {
    padding: CHAT_PADDING,
    paddingBottom: 20,
  },
  inputArea: {
    minHeight: 100,
    justifyContent: "center",
    alignItems: "center",
    gap: 4,
  },
  ctaButton: {
    width: "100%",
    paddingVertical: 16,
    borderRadius: 24,
    alignItems: "center",
  },
  ctaButtonText: {
    fontSize: 16,
    fontWeight: "600",
  },
  chooseAgain: {
    width: "100%",
    minHeight: controlSize.sm.minHeight,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 24,
  },
  chooseAgainText: {
    fontSize: 15,
    fontWeight: fontWeight.semibold,
  },
});
