import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditCommunityPackDialog } from '../../src/components/EditCommunityPackDialog';
import type { CommunityPack } from '../../src/utils/communityLibrary';
import type { PackConfig } from '../../src/types/config';

const packA: PackConfig = {
  name: 'NIGHT BUS',
  useBuiltInSamples: true,
  samples: [],
  presets: [
    {
      pos: 0,
      name: 'LATE STOP',
      list: [
        { id: 'fx-1', effect: 'DELAY', time: 40, echo: 60 },
        { id: 'fx-2', effect: 'SAMPLE' }
      ]
    }
  ]
};

const packB: PackConfig = {
  name: 'SUNNY DUB',
  useBuiltInSamples: true,
  samples: [],
  presets: [
    {
      pos: 0,
      name: 'SPRING ROOM',
      list: [
        { id: 'fx-3', effect: 'REVERB', time: 70 },
        { id: 'fx-4', effect: 'SAMPLE' }
      ]
    }
  ]
};

const baseEntry: CommunityPack = {
  id: 'night-bus',
  title: 'Night Bus',
  description: 'Dark city echoes.',
  authorName: 'Warm-Tape-4821',
  useCount: 5,
  createdAt: 1795830070946,
  pack: packA
};

const toHash = (p: object) => `#pack=${Buffer.from(JSON.stringify(p)).toString('base64url')}`;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('EditCommunityPackDialog', () => {
  it('saves metadata-only changes without sending configJson', async () => {
    const user = userEvent.setup();
    const sentBodies: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      sentBodies.push(JSON.parse(String(init?.body)));
      return new Response(
        JSON.stringify({
          id: 'night-bus',
          type: 'pack',
          title: 'Night Bus V2',
          description: 'Updated notes.',
          authorName: 'Warm-Tape-4821',
          useCount: 5,
          createdAt: 1795830070946,
          shareHash: toHash({ name: 'NIGHT BUS', presets: [{ pos: 0, name: 'LATE STOP', list: [{ effect: 'DELAY', time: 0.4, echo: 0.6 }, { effect: 'SAMPLE' }] }] })
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const onSaved = vi.fn();
    render(
      <EditCommunityPackDialog
        apiBase=""
        entry={baseEntry}
        localPacks={[{ id: 'local-1', pack: packB }]}
        onClose={vi.fn()}
        onSaved={onSaved}
        onUnauthorized={vi.fn()}
      />
    );

    expect(screen.getByTestId('edit-community-pack-dialog')).toHaveTextContent(/Warm-Tape-4821/);
    const nameInput = screen.getByLabelText('Name');
    const descInput = screen.getByLabelText('Description');
    await user.clear(nameInput);
    await user.type(nameInput, 'Night Bus V2');
    await user.clear(descInput);
    await user.type(descInput, 'Updated notes.');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(sentBodies).toEqual([{ title: 'Night Bus V2', description: 'Updated notes.' }]);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onSaved.mock.calls[0][0].title).toBe('Night Bus V2');
  });

  it('sends serialized configJson when a replacement pack is selected', async () => {
    const user = userEvent.setup();
    const sentBodies: Array<Record<string, unknown>> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      sentBodies.push(JSON.parse(String(init?.body)));
      return new Response(
        JSON.stringify({
          id: 'night-bus',
          type: 'pack',
          title: 'Night Bus',
          description: 'Dark city echoes.',
          authorName: 'Warm-Tape-4821',
          useCount: 5,
          createdAt: 1795830070946,
          shareHash: toHash({ name: 'SUNNY DUB', presets: [{ pos: 0, name: 'SPRING ROOM', list: [{ effect: 'REVERB', time: 0.7 }, { effect: 'SAMPLE' }] }] })
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const onSaved = vi.fn();
    render(
      <EditCommunityPackDialog
        apiBase=""
        entry={baseEntry}
        localPacks={[{ id: 'local-1', pack: packB }]}
        onClose={vi.fn()}
        onSaved={onSaved}
        onUnauthorized={vi.fn()}
      />
    );

    await user.selectOptions(screen.getByLabelText('Presets'), 'local-1');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(sentBodies).toHaveLength(1);
    expect(typeof sentBodies[0].configJson).toBe('string');
    expect(JSON.parse(String(sentBodies[0].configJson)).name).toBe('SUNNY DUB');
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('shows 409 conflict links and handles 401 unauthorized', async () => {
    const user = userEvent.setup();
    let call = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      call += 1;
      if (call === 1) {
        return new Response(
          JSON.stringify({
            error: 'Duplicate configuration.',
            existingId: 'other-pack',
            existingTitle: 'Other Pack'
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ error: 'Expired' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    });

    const onUnauthorized = vi.fn();
    render(
      <EditCommunityPackDialog
        apiBase=""
        entry={baseEntry}
        localPacks={[]}
        onClose={vi.fn()}
        onSaved={vi.fn()}
        onUnauthorized={onUnauthorized}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    const link = await screen.findByRole('link', { name: /Other Pack/i });
    expect(link).toHaveAttribute('href', '/packs/other-pack');

    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
});
