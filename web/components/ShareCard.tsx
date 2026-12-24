"use client";
import { useEffect, useRef, useState } from "react";

/** Post, save or copy a harvest card. On a phone that can, the picture itself goes to any app. */
export function ShareCard({ url, image, text, name }: { url: string; image: string; text: string; name: string }) {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const [canSend, setCanSend] = useState(false);
  const file = useRef<File | null>(null);

  useEffect(() => {
    // The picture is fetched ahead, because a phone only opens its share sheet straight from the tap.
    if (!window.matchMedia("(pointer: coarse)").matches || !navigator.canShare) return;
    let live = true;
    fetch(image).then((r) => (r.ok ? r.blob() : null)).then((b) => {
      if (!b || !live) return;
      const f = new File([b], name, { type: "image/png" });
      if (navigator.canShare({ files: [f] })) { file.current = f; setCanSend(true); }
    }).catch(() => {});
    return () => { live = false; };
  }, [image, name]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied("yes"); } catch { setCopied("no"); }
    setTimeout(() => setCopied(null), 2500);
  };
  const post = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
  return (
    <div className="mt-6 flex flex-wrap items-center gap-3" data-testid="share-card">
      <a className="btn" href={post} target="_blank" rel="noreferrer">Post on X</a>
      {canSend ? <button type="button" className="btn btn-quiet" onClick={() => { void navigator.share({ files: [file.current!], text: `${text}\n${url}` }).catch(() => {}); }}>Share picture</button> : null}
      <a className="btn btn-quiet" href={image} download={name}>Save picture</a>
      <button type="button" className="btn btn-quiet" onClick={() => void copy()}>{copied === "yes" ? "Link copied" : "Copy link"}</button>
      <span className="sr-only" role="status">{copied === "yes" ? "Link copied." : ""}</span>
      {copied === "no" ? <span className="text-sm">Copy it from here: {url}</span> : null}
    </div>
  );
}
