import type { Metadata } from "next";
import { AppointmentsClient } from "./appointments-client";

export const metadata: Metadata = { title: "Rendez-vous" };

export default function AppointmentsPage() {
  return <AppointmentsClient />;
}
