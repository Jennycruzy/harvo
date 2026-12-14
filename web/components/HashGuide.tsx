import { canonical } from "@agent/canonical";
import { hashBody, type RunFile } from "@agent/record";
import { HASH_LEFT_OUT, JQ_FILTER, workedExample } from "@agent/hashsteps";

/** How a run's hash is made, with the exact steps and a worked example on one real run. */
export function HashGuide({ run, file, rawUrl }: { run: RunFile | null; file: string | null; rawUrl: string }) {
  const ex = run ? workedExample(run, canonical(hashBody(run))) : null;
  const name = file ? file.split("/").pop()! : "run.json";
  const cmd = run && file
    ? `curl -s ${rawUrl}/${file} -o ${name}
prev=$(jq -r .prevHash ${name})
printf '%s%s' "$prev" "$(jq -S -c '${JQ_FILTER}' ${name})" | sha256sum
jq -r .hash ${name}`
    : null;
  return (
    <section aria-labelledby="hashes" className="card mt-10">
      <h2 id="hashes" className="text-2xl font-black tracking-tight">How the hashes work</h2>
      <p className="mt-2 text-muted">Every run is one JSON file in the public record. Its hash ties it to the run before it, so changing any old file breaks every hash after it. You can recompute one yourself.</p>
      <ol className="mt-4 list-decimal space-y-3 pl-6">
        <li>
          <strong>What is hashed.</strong> The whole file except {HASH_LEFT_OUT.map((k, i) => <span key={k}>{i ? (i === HASH_LEFT_OUT.length - 1 ? " and " : ", ") : ""}<code>{k}</code></span>)}. That covers <code>n</code>, <code>slot</code>, <code>version</code>, <code>mode</code>, <code>owners</code> (every coin&apos;s numbers, CoinGecko fingerprints, quote, checks, simulation, transaction and written reason), <code>durationMs</code>, <code>alerts</code>, <code>note</code>, the memo repair lists and <code>prevHash</code>. The receipt signature <code>memoSig</code> is left out because it only exists after the hash does.
        </li>
        <li>
          <strong>Canonical JSON.</strong> The remaining fields are written as JSON with the keys sorted at every level (plain code-unit order), no spaces or line breaks, array order kept, and any key with no value left out. Strings and numbers are written exactly as the file has them.
        </li>
        <li>
          <strong>The hash.</strong> <code>hash = sha256(prevHash + canonicalJson)</code>: the 64 characters of <code>prevHash</code> joined directly to the canonical text, with nothing between them, as UTF-8, written as lowercase hex. <code>prevHash</code> is the <code>hash</code> of the run before. Run 1 starts from 64 zeros.
        </li>
        <li>
          <strong>The receipt.</strong> After the hash is made, the agent posts a Solana memo reading <code>harvo run &lt;n&gt; &lt;hash&gt;</code>. The page above checks that memo on chain.
        </li>
      </ol>
      {run && ex && cmd ? (
        <div className="mt-6">
          <h3 className="text-lg font-bold">Worked example: run {run.n}, the newest</h3>
          <p className="mt-1 text-sm text-muted">With <code>curl</code>, <code>jq</code> (version 1.7 or newer) and <code>sha256sum</code>:</p>
          <pre className="num mt-2 overflow-x-auto rounded-2xl bg-white p-4 text-sm"><code>{cmd}</code></pre>
          <dl className="num mt-3 space-y-1 break-all text-sm">
            <div><dt className="inline text-muted">prevHash (run {run.n - 1 > 0 ? run.n - 1 : "none"}): </dt><dd className="inline">{ex.prevHash}</dd></div>
            <div><dt className="inline text-muted">canonical text: </dt><dd className="inline">{ex.bodyLength.toLocaleString("en-US")} characters, starting <code>{ex.bodyStart}…</code></dd></div>
            <div><dt className="inline text-muted">sha256sum prints: </dt><dd className="inline">{ex.recomputed}</dd></div>
            <div><dt className="inline text-muted">the file&apos;s hash is: </dt><dd className="inline">{ex.stored}</dd></div>
          </dl>
          <p className="mt-2 text-sm">{ex.recomputed === ex.stored ? "The two match." : "The two differ here, so this run does not verify."} A newer run may exist by the time you read this; use its file name in place of this one.</p>
        </div>
      ) : (
        <p className="mt-6 text-sm text-muted">The newest run could not be read just now, so the worked example is not shown. The steps above still apply.</p>
      )}
    </section>
  );
}
