import { createClient } from "@/lib/supabase/server"
import { Card } from "@/components/ui"
import { CorporateProfileForm } from "@/components/business-center/profile-form"
import type { CorporateProfile } from "@/lib/business-center/profile"

export default async function CorporateProfilePage() {
  const supabase = await createClient()
  const { data, error } = await supabase.from("corporate_profile").select("*").eq("id", 1).maybeSingle()

  if (error) {
    return (
      <Card className="p-6">
        <p className="text-sm text-destructive">Could not load the corporate profile: {error.message}</p>
      </Card>
    )
  }

  const profile: CorporateProfile = {
    ...(data ?? {}),
    verified_fields: (data?.verified_fields as string[] | null) ?? [],
    updated_at: (data?.updated_at as string | null) ?? null,
  }

  return <CorporateProfileForm profile={profile} />
}
