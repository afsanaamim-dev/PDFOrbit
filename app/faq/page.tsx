import type { Metadata } from "next";
import InfoPage from "@/components/InfoPage";

export const metadata: Metadata = { title: "FAQ", description: "Frequently asked questions about PDFOrbit." };

export default function FAQPage() {
  return (
    <InfoPage title="Frequently Asked Questions" eyebrow="Help" sections={[
      { heading: "Do my PDFs leave my device?", paragraphs: ["Supported PDF operations run in the browser. They are not sent to a PDF processing server by this application."] },
      { heading: "How should I review converted results?", paragraphs: ["For conversions, OCR, or complex document layouts, review the downloaded result to confirm formatting and extracted content meet your needs."] },
      { heading: "What file sizes are accepted?", paragraphs: ["Very large or complex files may not process successfully in your browser."] },
      { heading: "Do I need an account?", paragraphs: ["No account is required for the core browser tools. An optional account enables profile management, processing-history metadata, usage accounting and future membership features."] },
    ]} />
  );
}
