import { Box, Stack } from "@mui/material";
import Explore from "./_tabs/explore";

export default async function Page({
  params,
  searchParams,
}: {
  params?: Promise<any>;
  searchParams?: Promise<any>;
}) {
  const { id } = await params;
  const sp = (await searchParams) ?? {};

  return (
    <Stack>
      <Explore
        batchId={id}
        ego={sp.ego ? String(sp.ego) : undefined}
        section={sp.section && sp.section !== "medoid" ? String(sp.section) : undefined}
      />
    </Stack>
  );
}
