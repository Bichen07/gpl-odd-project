import { Container, Stack, Typography } from "@mui/material";
import { notFound } from "next/navigation";
import TrialReplay from "../TrialReplay";

export default async function TrialReplayPage({ params }: { params: Promise<{ trialId: string }> }) {
  const { trialId } = await params;
  if (trialId !== "10230" && trialId !== "7342") notFound();
  const scope = { batch: trialId === "7342" ? "8" : "9", ego: "ITRI" };
  return <Container maxWidth="lg" component="main" sx={{ py: { xs: 2, sm: 4 } }}>
    <Stack spacing={2}>
      <Typography component="h1" variant="h4" fontWeight={700}>Collision Avoidability Analysis · Trial {trialId}</Typography>
      <TrialReplay trialId={trialId} scope={scope} />
    </Stack>
  </Container>;
}
