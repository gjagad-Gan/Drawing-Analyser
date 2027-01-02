import logo from "./assets/isc-logo.png";

/** The company logo has a white background, so always place it on white. */
export default function Logo({ className }: { className: string }) {
  return <img src={logo} width={805} height={255} alt="Indo Shell Cast Private Limited" className={`w-auto ${className}`} />;
}
