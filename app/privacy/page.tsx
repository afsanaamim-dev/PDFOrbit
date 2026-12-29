import type { Metadata } from "next";
import InfoPage from "@/components/InfoPage";

export const metadata: Metadata = { title: "Privacy Policy", description: "How PDFOrbit handles files and website information." };

export default function PrivacyPage() {
  return (
    <InfoPage title="Privacy Policy" eyebrow="Privacy" sections={[
      { heading: "Document processing", paragraphs: ["For supported tools, selected files are read and processed locally in the browser. PDFOrbit does not send those files to a PDF processing server.", "You remain responsible for the files you choose to process and for any downloaded copies."] },
      { heading: "Account and website data", paragraphs: ["Optional Supabase account features may store profile details, authentication sessions, subscription status, processing-history metadata, usage records, contact submissions, feedback and administrative audit events.", "The PDF file itself is not included in processing-history metadata. PDF contents should be kept on the user's device.", "Hosting, analytics and deployment platforms may receive standard technical request information such as IP address and browser type when configured or provided by the hosting environment."] },
      { heading: "Browser storage", paragraphs: ["Some Smart Features store document reference metadata, saved workflows or comparison data in browser local storage. These records do not upload PDF contents by themselves.", "Download URLs are temporary and should be revoked after use. Processed files remain in browser memory only until the page is reset or refreshed."] },
      { heading: "Privacy limitations", paragraphs: ["Visual redaction, OCR, image output and browser-local analysis may leave hidden metadata or underlying objects. Browser privacy claims do not guarantee certification-level redaction or complete document removal.", "Use PDFOrbit only for documents you own or are authorized to process."] },
    ]} />
  );
}
