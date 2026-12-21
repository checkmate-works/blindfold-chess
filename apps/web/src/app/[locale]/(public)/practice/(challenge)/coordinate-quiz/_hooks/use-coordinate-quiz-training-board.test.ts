// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { useCoordinateQuizTrainingBoard } from './use-coordinate-quiz-training-board';

const KEY = 'coordinateQuiz_trainingBoard';

describe('useCoordinateQuizTrainingBoard', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('starts with the starting position hidden', async () => {
    const { result } = renderHook(() => useCoordinateQuizTrainingBoard());

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(result.current.settings.showStartingPosition).toBe(false);
  });

  it('loads the choice stored on this device', async () => {
    localStorage.setItem(KEY, JSON.stringify({ showStartingPosition: true }));

    const { result } = renderHook(() => useCoordinateQuizTrainingBoard());

    await waitFor(() => expect(result.current.settings.showStartingPosition).toBe(true));
  });

  it('falls back to hidden when the stored value is not a boolean', async () => {
    localStorage.setItem(KEY, JSON.stringify({ showStartingPosition: 'yes' }));

    const { result } = renderHook(() => useCoordinateQuizTrainingBoard());

    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(result.current.settings.showStartingPosition).toBe(false);
  });

  it('stores a change under its own key, apart from the setup settings', async () => {
    const setup = JSON.stringify({ boardOrientation: 'black' });
    localStorage.setItem('coordinateQuiz_settings', setup);
    const { result } = renderHook(() => useCoordinateQuizTrainingBoard());
    await waitFor(() => expect(result.current.isLoaded).toBe(true));

    await act(async () => {
      result.current.updateSettings({ showStartingPosition: true });
    });

    expect(JSON.parse(localStorage.getItem(KEY) ?? '{}')).toEqual({ showStartingPosition: true });
    expect(localStorage.getItem('coordinateQuiz_settings')).toBe(setup);
  });
});
