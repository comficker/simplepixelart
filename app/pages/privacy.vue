<script setup lang="ts">
useCustomSeoMeta({
  untranslated: true,
  title: "Privacy Policy",
  description: "Privacy Policy for SimplePixelArt.com. Learn how we collect, use, and protect your data.",
  keywords: "privacy policy, simplepixelart privacy, data protection",
  canonical: "https://simplepixelart.com/privacy",
});

const {openSettings} = useConsent()
</script>

<template>
  <div class="page prose">
    <h1>Privacy Policy</h1>
    <p class="page-meta">Last updated: December 2026</p>
    <p>This Privacy Policy describes how SimplePixelArt.com ("we", "us", or "our") collects, uses, and shares information when you use our website at <strong>simplepixelart.com</strong>.</p>

    <h2>Information We Collect</h2>
    <ul>
      <li><strong>Account information:</strong> If you sign in with Google, we receive your name, email address, and profile picture from Google. We use this to create and manage your account.</li>
      <li><strong>Usage data:</strong> We collect anonymous data about how you use the site (pages visited, features used) through Google Analytics. This data does not identify you personally.</li>
      <li><strong>User-generated content:</strong> Pixel art you create and choose to publish is stored on our servers and displayed publicly.</li>
      <li><strong>Cookies:</strong> We use cookies to keep you logged in, remember your preferences, and serve advertisements.</li>
    </ul>

    <h2>How We Use Your Information</h2>
    <ul>
      <li>To provide and improve our pixel art editor and gallery services.</li>
      <li>To display your published artwork in your creator profile and the public gallery.</li>
      <li>To analyze site usage and improve the user experience.</li>
      <li>To show advertisements that help keep the service free.</li>
    </ul>

    <h2>Advertising</h2>
    <p>We use Google AdSense to display advertisements on this site. Google and its partners may use cookies to serve ads based on your prior visits to this website and other sites on the internet.</p>
    <ul>
      <li>Google's use of advertising cookies enables it and its partners to serve ads based on your visits to simplepixelart.com and/or other sites on the Internet.</li>
      <li>You may opt out of personalized advertising by visiting <a href="https://www.google.com/settings/ads" target="_blank" rel="noopener noreferrer">Google Ads Settings</a>.</li>
      <li>You may also opt out at <a href="https://www.aboutads.info" target="_blank" rel="noopener noreferrer">aboutads.info</a>.</li>
    </ul>

    <h2>{{ $t('p_privacy.consentTitle') }}</h2>
    <p>{{ $t('p_privacy.consentWho') }}</p>
    <p>{{ $t('p_privacy.consentChange') }}</p>
    <button type="button" class="btn" @click="openSettings">{{ $t('p_privacy.cookieSettings') }}</button>

    <h2>{{ $t('p_privacy.rightsTitle') }}</h2>
    <p>{{ $t('p_privacy.rightsIntro') }}</p>
    <ul>
      <li>{{ $t('p_privacy.rightsAccess') }}</li>
      <li>{{ $t('p_privacy.rightsCorrect') }} <NuxtLinkLocale to="/settings">{{ $t('p_privacy.rightsCorrectLink') }}</NuxtLinkLocale></li>
      <li>{{ $t('p_privacy.rightsDelete') }}</li>
      <li>{{ $t('p_privacy.rightsWithdraw') }}</li>
      <li>{{ $t('p_privacy.rightsObject') }}</li>
    </ul>
    <p>{{ $t('p_privacy.rightsHow') }} <a href="mailto:comficker@gmail.com?subject=Privacy%20Request">comficker@gmail.com</a></p>
    <p>{{ $t('p_privacy.feedbackEmail') }} <a href="mailto:hello@simplepixelart.com?subject=Privacy%20Request">hello@simplepixelart.com</a></p>

    <h2>Windows App</h2>
    <p>The Simple Pixel Art app for Windows opens our pixel art editor in its own window, and this policy covers it too. It shows no ads and sells nothing.</p>
    <ul>
      <li>Your drawings are saved on your PC, in the storage of Microsoft Edge. Clearing the data Edge keeps for simplepixelart.com, or removing the app together with its data, deletes them.</li>
      <li>The app does not ask you to sign in. If you are already signed in to simplepixelart.com in Edge, the app uses that account and saves your drawings to it.</li>
      <li>The app collects the same anonymous usage data as the website.</li>
    </ul>

    <h2>Third-Party Services</h2>
    <ul>
      <li><strong>Google Analytics:</strong> We use Google Analytics to understand how visitors interact with our site. Google Analytics collects data such as your IP address, browser type, and pages visited. See <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google's Privacy Policy</a>.</li>
      <li><strong>Google Sign-In:</strong> We use Google OAuth for authentication. When you log in with Google, Google's <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a> applies to the information you provide to Google.</li>
      <li><strong>Google AdSense:</strong> We use Google AdSense to serve ads. Google AdSense uses cookies and web beacons to report ad interactions. See <a href="https://policies.google.com/technologies/ads" target="_blank" rel="noopener noreferrer">Google's Advertising Policy</a>.</li>
    </ul>

    <h2>Cookies</h2>
    <p>We use the following types of cookies:</p>
    <ul>
      <li><strong>Essential cookies:</strong> Required for site functionality, such as keeping you logged in.</li>
      <li><strong>Analytics cookies:</strong> Help us understand how visitors use the site (Google Analytics).</li>
      <li><strong>Advertising cookies:</strong> Used by Google AdSense to serve relevant advertisements.</li>
    </ul>
    <p>You can control cookies through your browser settings. Disabling certain cookies may affect site functionality.</p>

    <h2>Data Retention</h2>
    <p>We retain your account data and published pixel art for as long as your account is active. You can delete your account and associated data by contacting us at <a href="mailto:comficker@gmail.com">comficker@gmail.com</a>.</p>

    <h2>Children's Privacy</h2>
    <p>SimplePixelArt.com is not directed at children under 13 years of age. We do not knowingly collect personal information from children under 13. If you believe a child has provided us with personal information, please contact us.</p>

    <h2>Changes to This Policy</h2>
    <p>We may update this Privacy Policy from time to time. We will notify you of significant changes by posting the new policy on this page with an updated date.</p>

    <h2>Contact Us</h2>
    <p>If you have any questions about this Privacy Policy, please contact us at <a href="mailto:comficker@gmail.com">comficker@gmail.com</a>.</p>

    <div class="tags">
      <div class="item"><NuxtLinkLocale to="/">Home</NuxtLinkLocale></div>
      <div class="item"><NuxtLinkLocale to="/about" target="_blank" rel="noopener">About</NuxtLinkLocale></div>
      <div class="item"><NuxtLinkLocale to="/terms" target="_blank" rel="noopener">Terms of Service</NuxtLinkLocale></div>
      <div class="item"><NuxtLinkLocale to="/contact" target="_blank" rel="noopener">Contact</NuxtLinkLocale></div>
      <div class="item"><NuxtLinkLocale to="/dmca" target="_blank" rel="noopener">DMCA</NuxtLinkLocale></div>
      <div class="item"><NuxtLinkLocale to="/guidelines" target="_blank" rel="noopener">Community Guidelines</NuxtLinkLocale></div>
    </div>
  </div>
</template>
