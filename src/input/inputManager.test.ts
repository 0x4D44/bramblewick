import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLAYER_SETTINGS } from '../core/types';
import { InputManager } from './inputManager';

function createPointerEvent(
  type: string,
  init: {
    pointerId?: number;
    pointerType?: string;
    clientX?: number;
    clientY?: number;
    button?: number;
    pressure?: number;
    shiftKey?: boolean;
  } = {},
): PointerEvent {
  // jsdom does not always ship PointerEvent constructor; MouseEvent + property patching works reliably
  const ev = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: init.clientX ?? 0,
    clientY: init.clientY ?? 0,
    button: init.button ?? 0,
    shiftKey: init.shiftKey ?? false,
  }) as unknown as PointerEvent;
  Object.defineProperty(ev, 'pointerId', { value: init.pointerId ?? 1 });
  Object.defineProperty(ev, 'pointerType', { value: init.pointerType ?? 'mouse' });
  Object.defineProperty(ev, 'pressure', { value: init.pressure ?? 0.5 });
  return ev;
}

describe('InputManager', () => {
  let canvas: HTMLCanvasElement;
  let input: InputManager;

  beforeEach(() => {
    canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 800,
      right: 1000,
      bottom: 800,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    document.body.appendChild(canvas);
    input = new InputManager(canvas);
  });

  afterEach(() => {
    input.dispose();
    canvas.remove();
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: undefined,
    });
    vi.restoreAllMocks();
  });

  it('ignores pointerdowns inside the top-left Almanac safe zone', () => {
    canvas.dispatchEvent(
      createPointerEvent('pointerdown', { pointerId: 1, pointerType: 'touch', clientX: 60, clientY: 25 }),
    );
    const frame = input.poll(0.016);
    expect(frame.moveX).toBe(0);
    expect(frame.moveY).toBe(0);
    expect(input.getVirtualStickVisual().active).toBe(false);
  });

  it('handles floating left-thumb movement stick with deadzone and forward-up orientation', () => {
    canvas.dispatchEvent(
      createPointerEvent('pointerdown', { pointerId: 10, pointerType: 'touch', clientX: 180, clientY: 600 }),
    );
    // Drag straight up by 56 px -> forward (+1 moveY)
    canvas.dispatchEvent(
      createPointerEvent('pointermove', { pointerId: 10, pointerType: 'touch', clientX: 180, clientY: 544 }),
    );
    let frame = input.poll(0.016);
    expect(frame.mode).toBe('touch');
    expect(frame.moveX).toBeCloseTo(0, 3);
    expect(frame.moveY).toBeCloseTo(1, 3);
    expect(input.getVirtualStickVisual().active).toBe(true);

    // Release clears stick cleanly
    canvas.dispatchEvent(
      createPointerEvent('pointerup', { pointerId: 10, pointerType: 'touch', clientX: 180, clientY: 544 }),
    );
    frame = input.poll(0.016);
    expect(frame.moveX).toBe(0);
    expect(frame.moveY).toBe(0);
    expect(input.getVirtualStickVisual().active).toBe(false);
  });

  it('orbits camera on right-side touch drag respecting sensitivity and invertCameraY', () => {
    input.updateSettings({ ...DEFAULT_PLAYER_SETTINGS, cameraSensitivity: 1.5, invertCameraY: false });
    canvas.dispatchEvent(
      createPointerEvent('pointerdown', { pointerId: 11, pointerType: 'touch', clientX: 700, clientY: 400 }),
    );
    canvas.dispatchEvent(
      createPointerEvent('pointermove', { pointerId: 11, pointerType: 'touch', clientX: 750, clientY: 360 }),
    );
    const frameNormal = input.poll(0.016);
    expect(frameNormal.lookDeltaX).toBeGreaterThan(0);
    expect(frameNormal.lookDeltaY).toBeLessThan(0);

    // Invert Y flips vertical sign
    input.updateSettings({ ...DEFAULT_PLAYER_SETTINGS, cameraSensitivity: 1.5, invertCameraY: true });
    canvas.dispatchEvent(
      createPointerEvent('pointermove', { pointerId: 11, pointerType: 'touch', clientX: 750, clientY: 320 }),
    );
    const frameInverted = input.poll(0.016);
    expect(frameInverted.lookDeltaY).toBeGreaterThan(0);
  });

  it('switches right-side touch drag into direct-aim spray when spray lock is active', () => {
    input.setSprayLock(true);
    canvas.dispatchEvent(
      createPointerEvent('pointerdown', { pointerId: 12, pointerType: 'touch', clientX: 750, clientY: 400 }),
    );
    canvas.dispatchEvent(
      createPointerEvent('pointermove', { pointerId: 12, pointerType: 'touch', clientX: 800, clientY: 200 }),
    );
    const frame = input.poll(0.016);
    expect(frame.spraying).toBe(true);
    expect(frame.directAimActive).toBe(true);
    expect(frame.aimNdcX).toBeCloseTo(0.6, 2);
    expect(frame.aimNdcY).toBeCloseTo(0.5, 2);
    expect(frame.lookDeltaX).toBe(0);
  });

  it('supports Apple Pencil direct-point spray aiming and pressure fan shaping without orbiting camera', () => {
    canvas.dispatchEvent(
      createPointerEvent('pointerdown', {
        pointerId: 20,
        pointerType: 'pen',
        clientX: 500,
        clientY: 200,
        pressure: 0.82,
      }),
    );
    const frame = input.poll(0.016);
    expect(frame.mode).toBe('pencil');
    expect(frame.spraying).toBe(true);
    expect(frame.directAimActive).toBe(true);
    expect(frame.aimNdcX).toBeCloseTo(0, 3);
    expect(frame.aimNdcY).toBeCloseTo(0.5, 3);
    expect(frame.penPressure).toBeCloseTo(0.82, 2);
    expect(frame.lookDeltaX).toBe(0);
    expect(frame.lookDeltaY).toBe(0);
  });

  it('supports desktop WASD movement, Space spray, E interact, Q Pip Ping, and pause clearing', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }));

    const frame1 = input.poll(0.016);
    expect(frame1.mode).toBe('keyboard_mouse');
    expect(frame1.moveX).toBeCloseTo(Math.SQRT1_2, 3);
    expect(frame1.moveY).toBeCloseTo(Math.SQRT1_2, 3);
    expect(frame1.spraying).toBe(true);
    expect(frame1.interactPressed).toBe(true);
    expect(frame1.pingSpeckPressed).toBe(true);

    // One-frame triggers clear on the next poll
    const frame2 = input.poll(0.016);
    expect(frame2.interactPressed).toBe(false);
    expect(frame2.pingSpeckPressed).toBe(false);

    // Pause zeros all held state
    input.setPaused(true);
    const framePaused = input.poll(0.016);
    expect(framePaused.moveX).toBe(0);
    expect(framePaused.spraying).toBe(false);
  });

  it('polls standard Gamepad API sticks, triggers, and face buttons with live mode switch', () => {
    const mockPad = {
      connected: true,
      axes: [0.8, -0.6, 0.5, 0],
      buttons: Array.from({ length: 12 }, (_, idx) => ({
        pressed: idx === 0 || idx === 3 || idx === 7,
        touched: idx === 0 || idx === 3 || idx === 7,
        value: idx === 7 ? 0.9 : idx === 0 || idx === 3 ? 1 : 0,
      })),
    } as unknown as Gamepad;

    const getGamepadsSpy = vi.fn(() => [mockPad]);
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: getGamepadsSpy,
    });

    const frame = input.poll(0.05);
    expect(frame.mode).toBe('gamepad');
    expect(frame.moveX).toBeGreaterThan(0.5);
    expect(frame.moveY).toBeGreaterThan(0.3);
    expect(frame.lookDeltaX).toBeGreaterThan(0);
    expect(frame.spraying).toBe(true);
    expect(frame.interactPressed).toBe(true);
    expect(frame.pingSpeckPressed).toBe(true);
  });

  it('starts 1-finger direct-aim wash when touching a grimy surface without Spray Lock, and orbits on 2-finger drag', () => {
    input.dispose();
    const directInput = new InputManager(canvas, {
      shouldDirectWashTouchAt: (ndcX, ndcY) => ndcY < 0.3 && ndcX < 0.8,
    });

    // Upper-left grimy Stove (x=200, y=320 -> outside bottom-left stick zone!) immediately washes!
    canvas.dispatchEvent(
      createPointerEvent('pointerdown', { pointerId: 30, pointerType: 'touch', clientX: 200, clientY: 320 }),
    );
    canvas.dispatchEvent(
      createPointerEvent('pointermove', { pointerId: 30, pointerType: 'touch', clientX: 240, clientY: 340 }),
    );
    let frame = directInput.poll(0.016);
    expect(frame.spraying).toBe(true);
    expect(frame.directAimActive).toBe(true);
    expect(frame.lookDeltaX).toBe(0);

    // Adding a second finger switches cleanly to 2-finger camera orbit (stops spraying)
    canvas.dispatchEvent(
      createPointerEvent('pointerdown', { pointerId: 31, pointerType: 'touch', clientX: 600, clientY: 320 }),
    );
    canvas.dispatchEvent(
      createPointerEvent('pointermove', { pointerId: 30, pointerType: 'touch', clientX: 290, clientY: 340 }),
    );
    frame = directInput.poll(0.016);
    expect(frame.spraying).toBe(false);
    expect(frame.directAimActive).toBe(false);
    expect(frame.lookDeltaX).toBeGreaterThan(0);

    directInput.dispose();
  });

  it('prioritizes 1-finger direct wash on a grimy creature in the bottom-left zone before spawning the movement stick', () => {
    input.dispose();
    const creatureInput = new InputManager(canvas, {
      shouldPrioritizeDirectTouchAt: (ndcX, ndcY) => ndcX < -0.5 && ndcY < -0.3,
    });

    // Touch directly on a grimy creature sitting at bottom-left (clientX=160, clientY=620)
    canvas.dispatchEvent(
      createPointerEvent('pointerdown', { pointerId: 40, pointerType: 'touch', clientX: 160, clientY: 620 }),
    );
    const frame = creatureInput.poll(0.016);
    expect(frame.spraying).toBe(true);
    expect(frame.directAimActive).toBe(true);
    expect(creatureInput.getVirtualStickVisual().active).toBe(false);

    creatureInput.dispose();
  });

  it('triggers one-frame Kettle-Hop via KeyF, triggerHop(), and gamepad B button', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }));
    expect(input.poll(0.016).hopPressed).toBe(true);
    expect(input.poll(0.016).hopPressed).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyF' }));

    input.triggerHop();
    expect(input.poll(0.016).hopPressed).toBe(true);
    expect(input.poll(0.016).hopPressed).toBe(false);

    const mockPadB = {
      connected: true,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 12 }, (_, idx) => ({
        pressed: idx === 1,
        touched: idx === 1,
        value: idx === 1 ? 1 : 0,
      })),
    } as unknown as Gamepad;
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: vi.fn(() => [mockPadB]),
    });
    expect(input.poll(0.016).hopPressed).toBe(true);
    expect(input.poll(0.016).hopPressed).toBe(false);
  });
});
