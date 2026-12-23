<script setup lang="ts">
useCustomSeoMeta({
  untranslated: true,
  title: "Community Guidelines",
  description: "Community guidelines for SimplePixelArt.com. Rules on user-generated pixel art, copyright, harassment, and what gets removed.",
  keywords: "community guidelines, simplepixelart rules, content policy, moderation",
  canonical: "https://simplepixelart.com/guidelines",
});
</script>

<template>
  <div class="page prose">
    <h1>Community Guidelines</h1>
    <p class="page-meta">Last updated: April 2026</p>
    <p>SimplePixelArt.com is a creative platform open to everyone. These guidelines keep it a safe, welcoming, and legal place for artists of all levels. Breaking them can result in removed artwork, suspended accounts, or permanent bans.</p>

    <h2>What's Not Allowed</h2>
    <ul>
      <li><strong>Illegal content</strong> — Anything that violates applicable law, including child sexual abuse material (CSAM), incitement to violence, or content that promotes terrorism.</li>
      <li><strong>Sexually explicit content</strong> — Nudity, pornography, or sexually suggestive material. SimplePixelArt is not an adult platform.</li>
      <li><strong>Hate speech</strong> — Content that attacks, threatens, or dehumanizes people based on race, ethnicity, national origin, religion, disability, gender, sexual orientation, or other protected characteristics.</li>
      <li><strong>Harassment & bullying</strong> — Targeted abuse, doxxing, or sustained insults toward other users.</li>
      <li><strong>Violence & gore</strong> — Graphic depictions of real-world violence, self-harm, or animal cruelty.</li>
      <li><strong>Copyright infringement</strong> — Uploading artwork that copies or closely traces protected characters, logos, or images without permission. See our <NuxtLinkLocale to="/dmca" target="_blank" rel="noopener">DMCA Policy</NuxtLinkLocale>.</li>
      <li><strong>Impersonation</strong> — Pretending to be another person, brand, or organization.</li>
      <li><strong>Spam & scams</strong> — Bulk low-effort uploads, phishing links, misleading promotions, or referral abuse.</li>
      <li><strong>Personal information</strong> — Publishing addresses, phone numbers, government IDs, or private data of yourself or others.</li>
      <li><strong>Malware</strong> — Uploading files or links that contain or distribute malicious code.</li>
    </ul>

    <h2 id="your-art">Your Art Stays Yours</h2>
    <ul>
      <li><strong>No AI training</strong> — We never use the artwork you upload to train AI models.</li>
      <li><strong>Not for sale</strong> — We don't sell your artwork or license it to others. You keep the copyright.</li>
      <li><strong>You choose the license</strong> — Every piece is all rights reserved unless you pick an open license (CC BY or CC0) when you publish.</li>
      <li><strong>AI is labelled</strong> — Pieces made with our AI generator carry an "AI" label, and the gallery's <em>Made with → Hand-pixelled</em> filter leaves them out.</li>
    </ul>

    <h2>Fan Art & Derivative Work</h2>
    <p>Fan art of copyrighted characters sits in a gray zone. We allow transformative pixel-art reinterpretations, but we will remove artwork on valid rights-holder request. If you're recreating an exact logo or frame-by-frame copy, expect a takedown.</p>

    <h2>Reporting Violations</h2>
    <p>Flag artwork that breaks these rules by emailing <a href="mailto:comficker@gmail.com?subject=Abuse%20Report">comficker@gmail.com</a>. Include:</p>
    <ul>
      <li>The URL of the artwork or profile.</li>
      <li>The rule you believe was broken.</li>
      <li>Any supporting context (screenshots, links).</li>
    </ul>
    <p>For copyright-specific issues, use our <NuxtLinkLocale to="/dmca" target="_blank" rel="noopener">DMCA process</NuxtLinkLocale> instead.</p>

    <h2>Enforcement</h2>
    <ul>
      <li><strong>First minor violation:</strong> Content removed, warning sent.</li>
      <li><strong>Repeated or severe violations:</strong> Account suspension or permanent ban.</li>
      <li><strong>Illegal content:</strong> Immediate removal and, where required, report to law enforcement (e.g., NCMEC for CSAM).</li>
    </ul>
    <p>We review reports manually and may remove content proactively when we detect violations. Decisions are final but can be appealed via <NuxtLinkLocale to="/contact" target="_blank" rel="noopener">Contact</NuxtLinkLocale>.</p>

    <h2>Age Requirements</h2>
    <p>You must be at least 13 years old to use SimplePixelArt.com. Users under 18 should have a parent or guardian review these guidelines.</p>

    <div class="tags">
      <div class="item"><NuxtLinkLocale to="/">Home</NuxtLinkLocale></div>
      <div class="item"><NuxtLinkLocale to="/about" target="_blank" rel="noopener">About</NuxtLinkLocale></div>
      <div class="item"><NuxtLinkLocale to="/terms" target="_blank" rel="noopener">Terms of Service</NuxtLinkLocale></div>
      <div class="item"><NuxtLinkLocale to="/privacy" target="_blank" rel="noopener">Privacy Policy</NuxtLinkLocale></div>
      <div class="item"><NuxtLinkLocale to="/dmca" target="_blank" rel="noopener">DMCA</NuxtLinkLocale></div>
      <div class="item"><NuxtLinkLocale to="/contact" target="_blank" rel="noopener">Contact</NuxtLinkLocale></div>
    </div>
  </div>
</template>
