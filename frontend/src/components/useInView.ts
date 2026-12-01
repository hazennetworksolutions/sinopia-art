import { useEffect, useRef, useState } from "react";

/**
 * Becomes true once the element has been near the viewport (lazy art
 * loading). `eager` items (the first screenful) start loading immediately,
 * so first art never waits on the observer's first frame.
 */
export function useInView<T extends Element>(rootMargin = "300px", eager = false): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(eager);
  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [rootMargin, seen]);
  return [ref, seen];
}
