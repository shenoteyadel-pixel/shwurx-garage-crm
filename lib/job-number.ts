import { createServiceClient } from "@/lib/supabase/server"

/** Next job number (SW-YYMM-0001) from the atomic `next_job_number()` counter. */
export async function nextJobNumber(): Promise<string> {
  const { data, error } = await createServiceClient().rpc("next_job_number")
  if (error || !data) throw new Error("Could not create a job number. Please try again.")
  return data as string
}
