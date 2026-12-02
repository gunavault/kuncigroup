"use client";
import { KpiBoard } from "@/components/kpi-board";
import { useMobile } from "./shell";

/** The full KPI board (scores, charts, monthly input with evidence, executive notes) on the phone. */
export function KpiView() {
  const { company, home } = useMobile();
  if (!home.can.kpi) return <p className="note">KPI perusahaan memerlukan akses seluruh perusahaan (Direksi, Manajer, Finance, HR, Supervisor atau Auditor).</p>;
  return <div className="m-kpi"><KpiBoard company={company} mode="full" /></div>;
}
