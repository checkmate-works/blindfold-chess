import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { CreateProblemChooser } from './CreateProblemChooser';

describe('CreateProblemChooser', () => {
  afterEach(cleanup);

  it('shows the choices only after the button is pressed, and closes on Escape', () => {
    render(
      <CreateProblemChooser label="Create Puzzle" text="Create" tourId="create">
        <p>choices</p>
      </CreateProblemChooser>
    );
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Create Puzzle' }));
    expect(screen.getByRole('dialog', { name: 'Create Puzzle' })).toBeTruthy();
    expect(screen.getByText('choices')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
