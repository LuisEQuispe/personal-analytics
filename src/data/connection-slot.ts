/** Stable facade: queued repositories resolve methods on the current generation, not a closed handle. */
export function connectionSlot<T extends object>() {
  let current: T | undefined;
  const facade = new Proxy({} as T, {
    get(_target, key) {
      // Promise resolution probes then even while maintenance has temporarily cleared the handle.
      if (key === 'then') return undefined;
      if (!current) throw new Error('La conexión está en mantenimiento; vuelve a intentar.');
      const value = Reflect.get(current, key);
      return typeof value === 'function' ? value.bind(current) : value;
    },
  });
  return { facade, set(value: T | undefined) { current = value; }, get() { return current; } };
}
