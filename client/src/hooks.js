import { useCallback, useEffect, useState } from 'react';

/** Load data with loading/error state and a reload function. */
export function useLoad(loader, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(async () => {
    try {
      const data = await loader();
      setState({ data, loading: false, error: null });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message }));
    }
  }, deps);
  useEffect(() => {
    reload();
  }, [reload]);
  const setData = (d) => setState((s) => ({ ...s, data: typeof d === 'function' ? d(s.data) : d }));
  return { ...state, reload, setData };
}
