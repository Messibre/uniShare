import { z } from "zod";

// The campuses a listing or a user can name. Each id is a row in the
// "campuses" table (inserted by a migration), so adding a campus means one
// line here and one INSERT in a new migration; tests/lib/campuses.test.ts
// fails until both exist.
export const CAMPUSES = [
  { id: "aau-sidist-kilo", name: "AAU Sidist Kilo" },
  { id: "aau-arat-kilo", name: "AAU Arat Kilo" },
  { id: "aau-amist-kilo", name: "AAU Amist Kilo (AAiT)" },
  { id: "aau-tikur-anbessa", name: "AAU Tikur Anbessa" },
  { id: "aastu", name: "Addis Ababa Science and Technology University" },
  { id: "kotebe", name: "Kotebe University of Education" },
  { id: "ecsu", name: "Ethiopian Civil Service University" },
  { id: "st-marys", name: "St. Mary's University" },
] as const;

export type CampusId = (typeof CAMPUSES)[number]["id"];

const CAMPUS_IDS = CAMPUSES.map((campus) => campus.id) as [
  CampusId,
  ...CampusId[],
];

export const campusIdSchema = z.enum(CAMPUS_IDS, {
  error: "Choose a campus from the list",
});

export function isCampusId(value: unknown): value is CampusId {
  return campusIdSchema.safeParse(value).success;
}

export function campusName(id: string | null | undefined): string | null {
  return CAMPUSES.find((campus) => campus.id === id)?.name ?? null;
}
