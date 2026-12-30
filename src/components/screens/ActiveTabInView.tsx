"use client";

import { useEffect, useRef } from "react";

/** 좁은 화면에서 탭 줄이 넘칠 때 지금 탭이 잘리지 않게 줄만 옆으로 민다. 페이지는 움직이지 않는다. */
export function ActiveTabInView() {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const nav = marker.current?.parentElement;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && active) nav.scrollLeft = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  }, []);
  return <span ref={marker} hidden />;
}
