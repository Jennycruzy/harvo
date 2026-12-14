import { Page } from "@/components/Shell";
import { VerifyView } from "@/components/VerifyView";
import { HashGuide } from "@/components/HashGuide";
import { loadIndex, loadRun } from "@/lib/server/data";
import { env } from "@/lib/server/env";

export const dynamic = "force-dynamic";

export default async function VerifyPage() {
  let run = null;
  let file: string | null = null;
  try {
    const last = (await loadIndex()).runs.at(-1);
    if (last) {
      run = await loadRun(last.n);
      file = last.file;
    }
  } catch {
    /* the guide still shows its steps without the example */
  }
  const rawUrl = `https://raw.githubusercontent.com/${env("DATA_REPO") ?? "Jennycruzy/harvo-record"}/${env("DATA_BRANCH") ?? "data"}`;
  return (
    <Page title="Verify the record" lead="Recompute every run's hash, check that each links to the one before, and read each run's receipt on Solana.">
      <VerifyView />
      <HashGuide run={run} file={file} rawUrl={rawUrl} />
    </Page>
  );
}
