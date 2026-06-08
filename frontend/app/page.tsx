import { Nebula } from "./components/Nebula"
import { StarField } from "./components/StarField"
import { SiteNav } from "./components/SiteNav"
import { SiteFooter } from "./components/SiteFooter"
import { MarketingHero } from "./components/MarketingHero"
import { MarketingNumbers } from "./components/MarketingNumbers"
import { MarketingFeatures } from "./components/MarketingFeatures"
import { MarketingManifesto } from "./components/MarketingManifesto"
import { MarketingField } from "./components/MarketingField"
import { MarketingPricing } from "./components/MarketingPricing"
import { MarketingCTA } from "./components/MarketingCTA"

export default function HomePage() {
  return (
    <div className="relative min-h-screen text-bone overflow-x-hidden">
      <Nebula />
      <StarField density={140} />
      <SiteNav />

      <main className="relative z-10">
        <MarketingHero />
        <MarketingNumbers />
        <MarketingFeatures />
        <MarketingManifesto />
        <MarketingField />
        <MarketingPricing />
        <MarketingCTA />
      </main>

      <SiteFooter />
    </div>
  )
}
