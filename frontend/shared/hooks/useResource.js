import { useCallback, useEffect, useRef, useState } from "react";

export function useResource(load, poll = 0) {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const controller = useRef(null);
    const reload = useCallback(async (quiet = false) => {
        if (!load) return;
        controller.current?.abort();
        const next = new AbortController();
        controller.current = next;
        try {
            const result = await load(next.signal);
            if (!next.signal.aborted) {
                setError("");
                setData(result);
            }
            return result;
        } catch (error) {
            if (!quiet && !next.signal.aborted) setError(error.message);
            return null;
        }
    }, [load]);
    useEffect(() => {
        reload();
        const timer = poll ? setInterval(() => { if (!document.hidden) reload(true); }, poll) : null;
        return () => { controller.current?.abort(); clearInterval(timer); };
    }, [reload, poll]);
    return { data, error, reload };
}
