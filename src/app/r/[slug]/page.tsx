import type { Metadata } from "next";
import { Suspense } from "react";
import { BookingClient } from "./booking-client";

export const metadata: Metadata = { title: "Prendre rendez-vous" };

async function Booking({ params }: { params: PageProps<"/r/[slug]">["params"] }) {
  const { slug } = await params;
  return <BookingClient slug={slug} />;
}

export default function BookingPage({ params }: PageProps<"/r/[slug]">) {
  return (
    <Suspense>
      <Booking params={params} />
    </Suspense>
  );
}
