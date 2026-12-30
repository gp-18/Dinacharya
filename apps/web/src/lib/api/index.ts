"use client";

import { getSupabase } from "@/lib/supabase/browser";

import { createApiClient } from "./client";
import type { components } from "./schema";

export { ApiError } from "./client";

export type Profile = components["schemas"]["Profile"];
/** The editable part of a profile, complete (what the Settings form holds and PUTs). */
export type ProfileSettings = Omit<Profile, "id" | "created_at" | "updated_at">;

type Schemas = components["schemas"];
export type Routine = Schemas["Routine"];
export type RoutineSave = Schemas["RoutineSave"];
export type Goal = Schemas["Goal"];
export type GoalCreate = Schemas["GoalCreate"];
export type GoalUpdate = Schemas["GoalUpdate"];
export type GoalRef = Schemas["GoalRef"];
export type Step = Schemas["Step"];
export type Todo = Schemas["Todo"];
export type TodoDay = Schemas["TodoDay"];
export type PlannedTodo = Schemas["PlannedTodo"];
export type TodoCreate = Schemas["TodoCreate"];
export type TodoUpdate = Schemas["TodoUpdate"];
export type InboxItem = Schemas["InboxItem"];
export type QuickAddPreview = Schemas["QuickAddPreview"];
export type SearchHit = Schemas["SearchHit"];
export type TodaySummary = Schemas["TodaySummary"];
export type Weather = Schemas["Weather"];
export type Shloka = Schemas["Shloka"];
export type TimeBlock = Schemas["TimeBlock"];
export type TimeBlockCreate = Schemas["TimeBlockCreate"];
export type TimeBlockUpdate = Schemas["TimeBlockUpdate"];
export type Breakdown = Schemas["Breakdown"];
export type WeekCard = Schemas["WeekCard"];
export type SavingsChallenge = Schemas["SavingsChallenge"];
export type SavingsWeek = Schemas["SavingsWeek"];
export type Ipo = Schemas["Ipo"];
export type IpoQuote = Schemas["IpoQuote"];
export type IpoFeed = Schemas["IpoFeed"];
export type IpoApplication = Schemas["IpoApplication"];
export type IpoApplicationUpdate = Schemas["IpoApplicationUpdate"];
export type DayCell = Schemas["DayCell"];
export type Trip = Schemas["Trip"];
export type TripCreate = Schemas["TripCreate"];
export type TripUpdate = Schemas["TripUpdate"];
export type PackingItem = Schemas["PackingItem-Output"];
export type CalendarItem = Schemas["CalendarItem"];
export type CalEvent = Schemas["Event"];
export type EventCreate = Schemas["EventCreate"];
export type EventUpdate = Schemas["EventUpdate"];
export type ComingItem = Schemas["ComingItem"];
export type Account = Schemas["Account"];
export type AccountCreate = Schemas["AccountCreate"];
export type AccountUpdate = Schemas["AccountUpdate"];
export type Category = Schemas["Category"];
export type CategoryCreate = Schemas["CategoryCreate"];
export type CategoryUpdate = Schemas["CategoryUpdate"];
export type Entry = Schemas["Entry"];
export type EntryCreate = Schemas["EntryCreate"];
export type EntryUpdate = Schemas["EntryUpdate"];
export type MonthSummary = Schemas["MonthSummary"];
export type CategorySpend = Schemas["CategorySpend"];
export type Bill = Schemas["Bill"];
export type BillCreate = Schemas["BillCreate"];
export type Jar = Schemas["Jar"];
export type SplitsOverview = Schemas["SplitsOverview"];
export type SplitCreate = Schemas["SplitCreate"];
export type ImportMapping = Schemas["ImportMapping"];
export type ImportPreview = Schemas["ImportPreview"];
export type ImportResult = Schemas["ImportResult"];
export type MoneyReport = Schemas["Report"];
export type Rule = Schemas["Rule"];
export type Page = Schemas["Page"];
export type PageNode = Schemas["PageNode"];
export type PageUpdate = Schemas["PageUpdate"];
export type PageCreate = Schemas["PageCreate"];
export type Backlink = Schemas["Backlink"];
export type Mention = Schemas["Mention"];
export type NoteHit = Schemas["NoteHit"];
export type ImportSummary = Schemas["ImportSummary"];
export type TemplateKey = Schemas["TemplateInfo"]["key"];
export type Habit = Schemas["Habit"];
export type HabitBoard = Schemas["HabitBoard"];
export type HabitCreate = Schemas["HabitCreate"];
export type HabitUpdate = Schemas["HabitUpdate"];
export type HabitHistory = Schemas["HabitHistory"];
export type JournalEntry = Schemas["JournalEntry"];
export type JournalWrite = Schemas["JournalWrite"];
export type MoodOverview = Schemas["MoodOverview"];
export type MoodPeriod = Schemas["MoodPeriod"];
export type HealthDay = Schemas["HealthDay"];
export type HealthLogWrite = Schemas["HealthLogWrite"];
export type WorkoutWrite = Schemas["WorkoutWrite"];
export type Exercise = Schemas["Exercise-Output"];
export type MealWeek = Schemas["MealWeek"];
export type MealWrite = Schemas["MealWrite"];
export type PrepBoard = Schemas["PrepBoard"];
export type PrepItem = Schemas["PrepItem"];
export type PrepItemCreate = Schemas["PrepItemCreate"];
export type PrepItemUpdate = Schemas["PrepItemUpdate"];
export type PrepTrack = Schemas["PrepItem"]["track"];
export type Revision = Schemas["Revision"];
export type MockInterview = Schemas["MockInterview"];
export type MockCreate = Schemas["MockCreate"];
export type FamilyBoard = Schemas["FamilyBoard"];
export type Person = Schemas["Person"];
export type PersonCreate = Schemas["PersonCreate"];
export type PersonUpdate = Schemas["PersonUpdate"];
export type Chore = Schemas["Chore"];
export type ChoreCreate = Schemas["ChoreCreate"];
export type SharedList = Schemas["SharedList"];
export type Plant = Schemas["Plant"];
export type PlantCreate = Schemas["PlantCreate"];
export type FamilyColor = Schemas["Person"]["color"];
export type LibraryBoard = Schemas["LibraryBoard"];
export type Book = Schemas["Book"];
export type BookCreate = Schemas["BookCreate"];
export type BookUpdate = Schemas["BookUpdate"];
export type LearningCreate = Schemas["LearningCreate"];

/** The browser's API client. Calls go to /api/... on this origin (rewritten to the API). */
export const api = createApiClient({
  // Offline, refreshing an expired session fails: send the request anyway so the
  // service worker can answer from its cache.
  getToken: async () => {
    try {
      return (await getSupabase().auth.getSession()).data.session?.access_token ?? null;
    } catch {
      return null;
    }
  },
  onUnauthorized: () => {
    if (!window.location.pathname.startsWith("/login")) {
      // A full reload on purpose: drops all cached data once the session is gone.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    }
  },
});
export type MonthPlan = Schemas["MonthPlan"];
export type MonthWeek = Schemas["MonthWeek"];
export type MonthDay = Schemas["MonthDay"];
export type Candidate = Schemas["Candidate"];
export type DayPlanDraft = Schemas["DayPlanDraft"];
export type DayPlanSave = Schemas["DayPlanSave"];
export type DayPlanResult = Schemas["DayPlanResult"];
export type PlacedBlock = Schemas["PlacedBlock"];
export type Insights = Schemas["Insights"];
export type CloseDay = Schemas["CloseDay"];
export type WeekPlanDraft = Schemas["WeekPlanDraft"];
export type WeekPlanSave = Schemas["WeekPlanSave"];
export type WeekTarget = Schemas["WeekTarget"];
export type InboxSort = Schemas["InboxSort"];
export type YearReview = Schemas["YearReview"];
