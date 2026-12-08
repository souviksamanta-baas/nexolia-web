import type { Metadata } from "next";
import { MktHeader } from "@/components/MktHeader";
import { MktFooter } from "@/components/MktFooter";

export const metadata: Metadata = {
  title: "Comenzar con Nexolia",
  description:
    "Contanos sobre tu negocio, elegí los módulos y activá tu cuenta Nexolia con 30 días de prueba.",
};

export default function ComenzarLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="onboard-body">
      <MktHeader />
      <main className="onboard-main">{children}</main>
      <MktFooter />
    </div>
  );
}
