import type { Metadata } from "next";
import InfoPage from "@/components/InfoPage";

export const metadata: Metadata = { title: "Terms of Service", description: "Terms for using PDFOrbit." };

export default function TermsPage() {
  return (
    <InfoPage title="Terms of Service" eyebrow="Legal" sections={[
      { heading: "Permitted use", paragraphs: ["Use PDFOrbit only with files you own or are authorized to process. You are responsible for compliance with applicable laws and document rights."] },
      { heading: "No guarantee", paragraphs: ["PDF tools can vary in output quality, especially with encrypted, damaged, scanned or complex documents. Always review downloaded results before distribution."] },
      { heading: "Feature availability", paragraphs: ["PDFOrbit may change, add or remove features. Always review converted or processed results before distribution."] },
    ]} />
  );
}
