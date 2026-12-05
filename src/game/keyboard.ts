import type { Input, Inputs, Side } from './engine';

export const keys = {
  blue: { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', shoot: 'Space', switchPlayer: 'KeyQ' },
  red: { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', shoot: 'Enter', switchPlayer: 'ShiftRight' },
} as const;

export function createKeyboard(side?: Side) {
  const controls = new Set<string>(side ? Object.values(keys[side]) : [...Object.values(keys.blue), ...Object.values(keys.red)]);
  const held = new Set<string>();
  const releases = new Set<string>();
  const switches = new Set<string>();

  function axis(negative: string, positive: string): Input['x'] {
    const left = held.has(negative);
    const right = held.has(positive);
    return left === right ? 0 : right ? 1 : -1;
  }

  function readPlayer(side: Side): Input {
    const bindings = keys[side];
    return {
      x: axis(bindings.left, bindings.right), y: axis(bindings.up, bindings.down),
      shootHeld: held.has(bindings.shoot), shootReleased: releases.delete(bindings.shoot),
      switchPlayer: switches.delete(bindings.switchPlayer),
    };
  }

  return {
    handles: (code: string) => controls.has(code),
    press(code: string, repeat: boolean) {
      if (repeat || !controls.has(code) || held.has(code)) return;
      held.add(code);
      if (code === keys.blue.switchPlayer || code === keys.red.switchPlayer) switches.add(code);
    },
    release(code: string) {
      if (held.delete(code) && (code === keys.blue.shoot || code === keys.red.shoot)) releases.add(code);
    },
    sample: (): Inputs => ({ blue: readPlayer('blue'), red: readPlayer('red') }),
    clear() {
      held.clear();
      releases.clear();
      switches.clear();
    },
  };
}
