import type { Metadata } from "next";
import InfoPage from "@/components/InfoPage";

export const metadata: Metadata = { title: "About", description: "About PDFOrbit and its browser-first document processing approach." };

export default function AboutPage() {
  return (
    <InfoPage title="About PDFOrbit" eyebrow="Our Project" sections={[
      { heading: "Private by Architecture. Simple by Design.", paragraphs: ["PDFOrbit is a browser-first PDF toolkit designed to make routine document tasks accessible without forcing account registration."] },
      { heading: "Browser-side processing", paragraphs: ["Supported operations process selected files inside the user's browser. PDFOrbit does not use a PDF upload service for ordinary processing.", "Unavailable operations do not produce placeholder output or send files to a third-party service."] },
    ]} />
  );
}
