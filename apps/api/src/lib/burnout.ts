import type { BurnoutAssessmentDto } from "@campus/shared";

export interface BurnoutInputs {
  recentMoodScores: number[];      // 1 (struggling) to 5 (great), past 7 days
  averageSleepHours: number | null; // past 7 days
  upcomingExamsIn14Days: number;
  maxExamStress: number;           // 1 to 5
  pomodoroMinutesLast7Days: number;
}

// Transparent, non-medical formula: every point comes from clear inputs the student can inspect
export function calculateBurnoutRisk(input: BurnoutInputs): BurnoutAssessmentDto {
  const factors: BurnoutAssessmentDto["factors"] = [];

  // 1. Mood strain (0 to 30 points)
  let moodPoints = 10;
  let moodExplanation = "No recent mood check-ins logged yet, using a neutral baseline.";
  if (input.recentMoodScores.length > 0) {
    const avgMood =
      input.recentMoodScores.reduce((sum, s) => sum + s, 0) /
      input.recentMoodScores.length;
    moodPoints = Math.round(((5 - avgMood) / 4) * 30);
    moodExplanation = `Your 7-day average mood is ${avgMood.toFixed(1)} out of 5.`;
  }
  factors.push({
    name: "Recent mood load",
    points: Math.max(0, Math.min(30, moodPoints)),
    maxPoints: 30,
    explanation: moodExplanation
  });

  // 2. Sleep debt (0 to 30 points)
  let sleepPoints = 8;
  let sleepExplanation = "No recent sleep logs yet, using a neutral baseline.";
  if (input.averageSleepHours !== null) {
    if (input.averageSleepHours >= 7.5) {
      sleepPoints = 0;
    } else if (input.averageSleepHours >= 6.5) {
      sleepPoints = 10;
    } else if (input.averageSleepHours >= 5.5) {
      sleepPoints = 20;
    } else {
      sleepPoints = 30;
    }
    sleepExplanation = `Logged average sleep is ${input.averageSleepHours.toFixed(1)} hrs/night.`;
  }
  factors.push({
    name: "Sleep recovery",
    points: sleepPoints,
    maxPoints: 30,
    explanation: sleepExplanation
  });

  // 3. Exam pressure (0 to 25 points)
  const examCountPoints = Math.min(15, input.upcomingExamsIn14Days * 5);
  const stressBonus = input.upcomingExamsIn14Days > 0 ? Math.min(10, input.maxExamStress * 2) : 0;
  const examPoints = Math.min(25, examCountPoints + stressBonus);
  factors.push({
    name: "Upcoming exams",
    points: examPoints,
    maxPoints: 25,
    explanation:
      input.upcomingExamsIn14Days > 0
        ? `${input.upcomingExamsIn14Days} exam(s) within 14 days (highest stress rating: ${input.maxExamStress}/5).`
        : "No exams scheduled in the next 14 days."
  });

  // 4. Heavy focus blocks without rest (0 to 15 points)
  let studyPoints = 0;
  const hours = input.pomodoroMinutesLast7Days / 60;
  if (hours >= 28) studyPoints = 15;
  else if (hours >= 18) studyPoints = 10;
  else if (hours >= 10) studyPoints = 5;
  factors.push({
    name: "Study intensity",
    points: studyPoints,
    maxPoints: 15,
    explanation: `${hours.toFixed(1)} hrs of tracked focus sessions in the last 7 days.`
  });

  const score = factors.reduce((sum, f) => sum + f.points, 0);
  const level: BurnoutAssessmentDto["level"] =
    score >= 65 ? "elevated" : score >= 35 ? "moderate" : "low";

  const suggestion =
    level === "elevated"
      ? "Your recent week looks heavy. Consider protecting one extra hour of sleep, shrinking today's study list to two priorities, or chatting with a counselor."
      : level === "moderate"
        ? "You are carrying a noticeable load. Pair your next study block with a 5-minute stretch, water, and an honest check-in."
        : "Your current pace looks steady. Keep honoring rest breaks alongside your study rhythm.";

  return { score, level, factors, suggestion };
}