import { SectionTitle } from "@/components/parts-network/bits"
import { PartsAssistant } from "@/components/parts-network/parts-assistant"

export default function AssistantPage() {
  return (
    <div className="flex flex-col gap-5">
      <SectionTitle
        title="AI Parts Intelligence"
        sub="Decode VINs, read part numbers from photos, check supersession and fitment, compare alternatives and prices. Every answer shows a confidence level and source. AI never guarantees fitment — a technician must confirm."
      />
      <PartsAssistant />
    </div>
  )
}
