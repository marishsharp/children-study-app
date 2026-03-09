import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { API_BASE, api } from "../lib/api";
import {
  Chapter,
  Habit,
  MonthlyProgress,
  ParentDashboard,
  Progress,
  Rewards,
  Subject,
  TabKey,
  Task,
  UserProfile,
} from "../lib/types";

const TABS: { key: TabKey; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: "home", label: "Home", icon: "home-outline" },
  { key: "plan", label: "Plan", icon: "calendar-outline" },
  { key: "focus", label: "Focus", icon: "timer-outline" },
  { key: "progress", label: "Progress", icon: "bar-chart-outline" },
  { key: "parent", label: "Parent", icon: "people-outline" },
];

const todayKey = () => new Date().toISOString().split("T")[0];

export default function Index() {
  const [activeTab, setActiveTab] = useState<TabKey>("home");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [studentName, setStudentName] = useState("");
  const [gradeLevel, setGradeLevel] = useState("");
  const [parentName, setParentName] = useState("");

  const [subjectName, setSubjectName] = useState("");
  const [examDate, setExamDate] = useState("2026-03-30");
  const [chapterTitle, setChapterTitle] = useState("");
  const [chapterUnits, setChapterUnits] = useState("4");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [dailyMinutes, setDailyMinutes] = useState("90");

  const [habitTitle, setHabitTitle] = useState("");
  const [explainTopic, setExplainTopic] = useState("");
const [tutorQuestion, setTutorQuestion] = useState("");
const [tutorAnswer, setTutorAnswer] = useState("");
  const [explainResult, setExplainResult] = useState<{
    simple_explanation: string;
    key_points: string[];
    memory_tip: string;
    quick_quiz: string[];
  } | null>(null);
  const [revisionSuggestions, setRevisionSuggestions] = useState<Task[]>([]);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [parentDashboard, setParentDashboard] = useState<ParentDashboard | null>(null);
  const [monthlyProgress, setMonthlyProgress] = useState<MonthlyProgress | null>(null);
  const [rewards, setRewards] = useState<Rewards | null>(null);

  const [timerSeconds, setTimerSeconds] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [focusTaskId, setFocusTaskId] = useState("");

  const pendingTasks = useMemo(
    () => tasks.filter((taskItem) => taskItem.status === "pending"),
    [tasks],
  );

  const completedToday = useMemo(
    () => tasks.filter((taskItem) => taskItem.status === "completed").length,
    [tasks],
  );

  useEffect(() => {
    if (!timerRunning) {
      return;
    }
    const id = setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(id);
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(id);
  }, [timerRunning]);

  const refreshDashboard = async (userId: string) => {
    const [subjectData, chapterData, taskData, habitData, rewardData, progressData, parentData, monthlyData, profile] =
      await Promise.all([
        api.get<Subject[]>(`/subjects/${userId}`),
        api.get<Chapter[]>(`/chapters/${userId}`),
        api.get<Task[]>(`/tasks/daily/${userId}?date=${todayKey()}`),
        api.get<Habit[]>(`/habits/${userId}`),
        api.get<Rewards>(`/rewards/${userId}`),
        api.get<Progress>(`/progress/${userId}`),
        api.get<ParentDashboard>(`/parent/dashboard/${userId}`),
        api.get<MonthlyProgress>(`/monthly/${userId}`),
        api.get<UserProfile>(`/users/${userId}`),
      ]);

    setUser(profile);
    setSubjects(subjectData);
    setChapters(chapterData);
    setTasks(taskData);
    setHabits(habitData);
    setRewards(rewardData);
    setProgress(progressData);
    setParentDashboard(parentData);
    setMonthlyProgress(monthlyData);

    if (!selectedSubjectId && subjectData.length > 0) {
      setSelectedSubjectId(subjectData[0].id);
    }
  };

  const withLoader = async (callback: () => Promise<void>) => {
    setLoading(true);
    setError("");
    try {
      await callback();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  const handleOnboarding = async () => {
    await withLoader(async () => {
      if (!studentName || !gradeLevel) {
        throw new Error("Please enter student name and grade.");
      }
      const profile = await api.post<UserProfile>("/onboarding", {
        student_name: studentName,
        grade_level: gradeLevel,
        parent_name: parentName || null,
      });
      setUser(profile);
      await refreshDashboard(profile.id);
    });
  };

  const handleAddSubject = async () => {
    if (!user) {
      return;
    }
    await withLoader(async () => {
      await api.post<Subject>("/subjects", {
        user_id: user.id,
        name: subjectName,
        exam_date: `${examDate}T00:00:00+00:00`,
        color: "#7C3AED",
      });
      setSubjectName("");
      await refreshDashboard(user.id);
    });
  };

  const handleAddChapter = async () => {
    if (!user) {
      return;
    }
    await withLoader(async () => {
      if (!selectedSubjectId) {
        throw new Error("Select a subject before adding chapters.");
      }
      await api.post<Chapter>("/chapters", {
        user_id: user.id,
        subject_id: selectedSubjectId,
        title: chapterTitle,
        total_units: Number(chapterUnits) || 1,
      });
      setChapterTitle("");
      setChapterUnits("4");
      await refreshDashboard(user.id);
    });
  };

  const handleGeneratePlan = async () => {
    if (!user) {
      return;
    }
    await withLoader(async () => {
      await api.post("/schedule/generate", {
        user_id: user.id,
        daily_minutes: Number(dailyMinutes) || 90,
        days: 14,
      });
      await refreshDashboard(user.id);
    });
  };

  const handleCompleteTask = async (taskId: string) => {
    if (!user) {
      return;
    }
    await withLoader(async () => {
      await api.post(`/tasks/${taskId}/complete`, { user_id: user.id });
      await refreshDashboard(user.id);
    });
  };

  const handleCreateHabit = async () => {
    if (!user) {
      return;
    }
    await withLoader(async () => {
      if (!habitTitle) {
        throw new Error("Enter a habit title.");
      }
      await api.post<Habit>("/habits", { user_id: user.id, title: habitTitle });
      setHabitTitle("");
      await refreshDashboard(user.id);
    });
  };

  const handleToggleHabit = async (habitId: string) => {
    if (!user) {
      return;
    }
    await withLoader(async () => {
      await api.post(`/habits/${habitId}/toggle`, { date: todayKey() });
      await refreshDashboard(user.id);
    });
  };

  const handleGenerateRevision = async () => {
    if (!user) {
      return;
    }
    await withLoader(async () => {
      const response = await api.post<{ suggestions: Task[] }>("/revision/suggest", {
        user_id: user.id,
      });
      setRevisionSuggestions(response.suggestions);
      await refreshDashboard(user.id);
    });
  };

  const handleExplain = async () => {
const handleTutor = async () => {
  await withLoader(async () => {
    const response = await api.post<{ answer: string }>("/api/tutor", {
      question: tutorQuestion,
      grade_level: gradeLevel || "Middle School",
    });

    setTutorAnswer(response.answer);
  });
};
    await withLoader(async () => {
      const response = await api.post<{
        simple_explanation: string;
        key_points: string[];
        memory_tip: string;
        quick_quiz: string[];
      }>("/ai/explain", {
        topic: explainTopic,
        grade_level: gradeLevel || "Middle School",
      });
      setExplainResult(response);
    });
  };

  const handleCompleteFocus = async () => {
    if (!user) {
      return;
    }
    const focusedMinutes = Math.max(5, Math.floor((25 * 60 - timerSeconds) / 60));
    await withLoader(async () => {
      await api.post("/focus/complete", {
        user_id: user.id,
        minutes: focusedMinutes,
        task_id: focusTaskId || null,
      });
      setTimerRunning(false);
      setTimerSeconds(25 * 60);
      await refreshDashboard(user.id);
    });
  };

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60)
      .toString()
      .padStart(2, "0");
    const secs = Math.floor(seconds % 60)
      .toString()
      .padStart(2, "0");
    return `${mins}:${secs}`;
  };

  const handleTabPress = (tabKey: TabKey) => {
    Keyboard.dismiss();
    setError("");
    setActiveTab(tabKey);
  };

  const renderOnboarding = () => (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.select({ ios: "padding", android: undefined })}
      >
        <ScrollView contentContainerStyle={styles.screenContent}>
          <View style={styles.heroCard}>
            <MaterialCommunityIcons name="school" size={32} color="#7C3AED" />
            <Text style={styles.title}>Smart Study Companion</Text>
            <Text style={styles.subtitle}>
              AI planner, focus timer, revision support, and parent-friendly progress summary.
            </Text>
            <Text style={styles.helperText}>Backend: {API_BASE}</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.label}>Student Name</Text>
            <TextInput
              value={studentName}
              onChangeText={setStudentName}
              placeholder="Enter student name"
              style={styles.input}
            />

            <Text style={styles.label}>Grade</Text>
            <TextInput
              value={gradeLevel}
              onChangeText={setGradeLevel}
              placeholder="Example: Grade 8"
              style={styles.input}
            />

            <Text style={styles.label}>Parent Name (Optional)</Text>
            <TextInput
              value={parentName}
              onChangeText={setParentName}
              placeholder="Enter parent name"
              style={styles.input}
            />

            <Pressable testID="onboarding_start_button" onPress={handleOnboarding} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>Get Started</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );

  const renderHome = () => (
    <View style={styles.tabView}>
      <View style={styles.row}>
        <View style={[styles.statCard, styles.violetSurface]}>
          <Text style={styles.statTitle}>Daily Completion</Text>
          <Text style={styles.statValue}>{completedToday}</Text>
          <Text style={styles.statMeta}>Tasks done today</Text>
        </View>
        <View style={[styles.statCard, styles.amberSurface]}>
          <Text style={styles.statTitle}>Pending</Text>
          <Text style={styles.statValue}>{pendingTasks.length}</Text>
          <Text style={styles.statMeta}>Tasks remaining · {chapters.length} chapters</Text>
        </View>
      </View>

      <View style={styles.row}>
        <View style={[styles.statCard, styles.successSurface]}>
          <Text style={styles.statTitle}>Points</Text>
          <Text style={styles.statValue}>{rewards?.points ?? 0}</Text>
          <Text style={styles.statMeta}>Rewards score</Text>
        </View>
        <View style={[styles.statCard, styles.blueSurface]}>
          <Text style={styles.statTitle}>Streak</Text>
          <Text style={styles.statValue}>{rewards?.streak ?? 0}</Text>
          <Text style={styles.statMeta}>Consecutive days</Text>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Habits</Text>
          <MaterialCommunityIcons name="check-circle-outline" size={22} color="#475569" />
        </View>
        {habits.length === 0 ? (
          <Text style={styles.bodyText}>Create a habit in Plan tab to start consistency tracking.</Text>
        ) : (
          habits.map((habit) => {
            const doneToday = habit.completed_dates.includes(todayKey());
            return (
              <Pressable
                testID={`habit_toggle_${habit.id}`}
                key={habit.id}
                onPress={() => handleToggleHabit(habit.id)}
                style={[styles.habitRow, doneToday ? styles.habitDone : null]}
              >
                <Text style={styles.habitText}>{habit.title}</Text>
                <Ionicons
                  name={doneToday ? "checkmark-circle" : "ellipse-outline"}
                  size={22}
                  color={doneToday ? "#10B981" : "#64748B"}
                />
              </Pressable>
            );
          })
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Badges</Text>
        <View style={styles.badgesWrap}>
          {(rewards?.badges ?? []).length === 0 ? (
            <Text style={styles.bodyText}>Complete tasks and focus sessions to unlock badges.</Text>
          ) : (
            (rewards?.badges ?? []).map((badge) => (
              <View key={badge} style={styles.badgeChip}>
                <Text style={styles.badgeChipText}>{badge}</Text>
              </View>
            ))
          )}
        </View>
      </View>
    </View>
  );

  const renderPlan = () => (
    <View style={styles.tabView}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Add Subject</Text>
        <TextInput value={subjectName} onChangeText={setSubjectName} placeholder="Subject name" style={styles.input} />
        <TextInput
          value={examDate}
          onChangeText={setExamDate}
          placeholder="Exam date YYYY-MM-DD"
          style={styles.input}
        />
        <Pressable testID="add_subject_button" style={styles.primaryButton} onPress={handleAddSubject}>
          <Text style={styles.primaryButtonText}>Save Subject</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Add Chapter</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalList}>
          {subjects.map((subject) => (
            <Pressable
              testID={`select_subject_${subject.id}`}
              key={subject.id}
              style={[styles.subjectChip, selectedSubjectId === subject.id ? styles.subjectChipActive : null]}
              onPress={() => setSelectedSubjectId(subject.id)}
            >
              <Text style={styles.subjectChipText}>{subject.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <TextInput
          value={chapterTitle}
          onChangeText={setChapterTitle}
          placeholder="Chapter title"
          style={styles.input}
        />
        <TextInput
          value={chapterUnits}
          onChangeText={setChapterUnits}
          keyboardType="number-pad"
          placeholder="Total units"
          style={styles.input}
        />
        <Pressable testID="add_chapter_button" style={styles.secondaryButton} onPress={handleAddChapter}>
          <Text style={styles.secondaryButtonText}>Save Chapter</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>AI Study Planner</Text>
        <TextInput
          value={dailyMinutes}
          onChangeText={setDailyMinutes}
          keyboardType="number-pad"
          placeholder="Daily study minutes"
          style={styles.input}
        />
        <Pressable testID="generate_plan_button" style={styles.primaryButton} onPress={handleGeneratePlan}>
          <Text style={styles.primaryButtonText}>Generate 14-Day Plan</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Today&apos;s Tasks</Text>
          <MaterialCommunityIcons name="playlist-check" size={22} color="#334155" />
        </View>
        {tasks.length === 0 ? (
          <Text style={styles.bodyText}>No tasks today. Generate a study plan first.</Text>
        ) : (
          tasks.map((task) => (
            <View key={task.id} style={styles.taskCard}>
              <View style={styles.taskTop}>
                <Text style={styles.taskTitle}>{task.title}</Text>
                <Text style={styles.taskMeta}>{task.estimated_minutes} min</Text>
              </View>
              <Text style={styles.taskMeta}>{task.subject_name ?? "Subject"}</Text>
              <Pressable
                testID={`complete_task_${task.id}`}
                onPress={() => handleCompleteTask(task.id)}
                style={[styles.secondaryButton, task.status === "completed" ? styles.disabledButton : null]}
                disabled={task.status === "completed"}
              >
                <Text style={styles.secondaryButtonText}>
                  {task.status === "completed" ? "Completed" : "Mark Complete"}
                </Text>
              </Pressable>
            </View>
          ))
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>AI Revision Scheduler</Text>
        <Pressable testID="revision_generate_button" style={styles.secondaryButton} onPress={handleGenerateRevision}>
          <Text style={styles.secondaryButtonText}>Generate Revision Tasks</Text>
        </Pressable>
        {revisionSuggestions.map((item) => (
          <View key={item.id} style={styles.listTile}>
            <Text style={styles.listTitle}>{item.title}</Text>
            <Text style={styles.listSub}>{item.planned_date}</Text>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>AI Concept Explainer</Text>
        <TextInput
          value={explainTopic}
          onChangeText={setExplainTopic}
          placeholder="Example: Photosynthesis"
          style={styles.input}
        />
        <Pressable testID="explain_topic_button" style={styles.primaryButton} onPress={handleExplain}>
          <Text style={styles.primaryButtonText}>Explain Concept</Text>
        </Pressable>
        {explainResult ? (
          <View style={styles.explainBox}>
            <Text style={styles.bodyText}>{explainResult.simple_explanation}</Text>
            {explainResult.key_points.map((point) => (
              <Text key={point} style={styles.listSub}>
                • {point}
              </Text>
            ))}
            <Text style={styles.memoryText}>Memory Tip: {explainResult.memory_tip}</Text>
          </View>
        ) : null}
      </View>
<View style={styles.card}>
  <Text style={styles.sectionTitle}>AI Concept Explainer</Text>

  <TextInput
    value={explainTopic}
    onChangeText={setExplainTopic}
    placeholder="Enter topic (Example: Photosynthesis)"
    style={styles.input}
  />

  <Pressable style={styles.primaryButton} onPress={handleExplain}>
    <Text style={styles.primaryButtonText}>Explain Concept</Text>
  </Pressable>

  {explainResult ? (
    <View style={styles.explainBox}>
      <Text style={styles.bodyText}>{explainResult}</Text>
    </View>
  ) : null}
</View>


{/* ADD AI TUTOR HERE */}

<View style={styles.card}>
  <Text style={styles.sectionTitle}>AI Tutor (Ask Anything)</Text>

  <TextInput
    value={tutorQuestion}
    onChangeText={setTutorQuestion}
    placeholder="Ask your question (Example: What is gravity?)"
    style={styles.input}
  />

  <Pressable style={styles.primaryButton} onPress={handleTutor}>
    <Text style={styles.primaryButtonText}>Ask AI Tutor</Text>
  </Pressable>

  {tutorAnswer ? (
    <View style={styles.explainBox}>
      <Text style={styles.bodyText}>{tutorAnswer}</Text>
    </View>
  ) : null}
</View>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Create Habit</Text>
        <TextInput
          value={habitTitle}
          onChangeText={setHabitTitle}
          placeholder="Example: Revise for 20 minutes"
          style={styles.input}
        />
        <Pressable testID="add_habit_button" style={styles.secondaryButton} onPress={handleCreateHabit}>
          <Text style={styles.secondaryButtonText}>Add Habit</Text>
        </Pressable>
      </View>
    </View>
  );

  const renderFocus = () => (
    <View style={styles.tabView}>
      <View style={styles.focusContainer}>
        <Text style={styles.focusTitle}>Pomodoro Focus Session</Text>
        <View style={styles.timerCircle}>
          <Text style={styles.timerText}>{formatTimer(timerSeconds)}</Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalList}>
          {pendingTasks.slice(0, 10).map((task) => (
            <Pressable
              testID={`focus_select_task_${task.id}`}
              key={task.id}
              onPress={() => setFocusTaskId(task.id)}
              style={[styles.subjectChip, focusTaskId === task.id ? styles.subjectChipActive : null]}
            >
              <Text style={styles.subjectChipText}>{task.title}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.timerControls}>
          <Pressable
            testID="focus_start_button"
            style={styles.timerButton}
            onPress={() => setTimerRunning(true)}
          >
            <Ionicons name="play" size={22} color="#0F172A" />
          </Pressable>
          <Pressable
            testID="focus_pause_button"
            style={styles.timerButton}
            onPress={() => setTimerRunning(false)}
          >
            <Ionicons name="pause" size={22} color="#0F172A" />
          </Pressable>
          <Pressable
            testID="focus_reset_button"
            style={styles.timerButton}
            onPress={() => {
              setTimerRunning(false);
              setTimerSeconds(25 * 60);
            }}
          >
            <Ionicons name="refresh" size={22} color="#0F172A" />
          </Pressable>
        </View>

        <Pressable testID="focus_complete_button" style={styles.primaryButton} onPress={handleCompleteFocus}>
          <Text style={styles.primaryButtonText}>Save Focus Session</Text>
        </Pressable>
      </View>
    </View>
  );

  const renderProgress = () => (
    <View style={styles.tabView}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Monthly Progress</Text>
        <Text style={styles.bodyText}>{monthlyProgress?.month ?? "Current Month"}</Text>
        <View style={styles.progressBarTrack}>
          <View
            style={[
              styles.progressBarFill,
              { width: `${Math.min(progress?.overall.completion_rate ?? 0, 100)}%` },
            ]}
          />
        </View>
        <Text style={styles.listSub}>Completion: {progress?.overall.completion_rate ?? 0}%</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Subject Performance</Text>
        {(progress?.subject_stats ?? []).map((subjectStat) => (
          <View key={subjectStat.subject_id} style={styles.listTile}>
            <Text style={styles.listTitle}>{subjectStat.subject_name}</Text>
            <Text style={styles.listSub}>{subjectStat.completion_rate}% complete</Text>
            <View style={styles.progressBarTrack}>
              <View
                style={[
                  styles.progressBarFill,
                  { width: `${Math.min(subjectStat.completion_rate, 100)}%` },
                ]}
              />
            </View>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Weekly Improvement</Text>
        {(monthlyProgress?.weekly_breakdown ?? []).map((week) => (
          <View key={week.label} style={styles.weekRow}>
            <Text style={styles.weekLabel}>{week.label}</Text>
            <View style={styles.weekBarTrack}>
              <View style={[styles.weekBarFill, { width: `${Math.min(week.tasks_completed * 12, 100)}%` }]} />
            </View>
            <Text style={styles.weekValue}>{week.tasks_completed}</Text>
          </View>
        ))}
      </View>
    </View>
  );

  const renderParent = () => (
    <View style={styles.tabView}>
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Parent Read-Only Dashboard</Text>
        <Text style={styles.bodyText}>Student: {parentDashboard?.student_name ?? "-"}</Text>
        <Text style={styles.bodyText}>Grade: {parentDashboard?.grade_level ?? "-"}</Text>
        <Text style={styles.bodyText}>Completion: {parentDashboard?.overall_completion_rate ?? 0}%</Text>
        <Text style={styles.bodyText}>Streak: {parentDashboard?.streak ?? 0} days</Text>
        <Text style={styles.bodyText}>Points: {parentDashboard?.points ?? 0}</Text>
        <Text style={styles.bodyText}>
          Habits Today: {parentDashboard?.habits_completed_today ?? 0}/{parentDashboard?.total_habits ?? 0}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Weak Subjects</Text>
        {(parentDashboard?.weak_subjects ?? []).length === 0 ? (
          <Text style={styles.bodyText}>No weak subjects detected currently.</Text>
        ) : (
          parentDashboard?.weak_subjects.map((subject) => (
            <View key={subject} style={styles.badgeChip}>
              <Text style={styles.badgeChipText}>{subject}</Text>
            </View>
          ))
        )}
      </View>
    </View>
  );

  if (!user) {
    return renderOnboarding();
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.select({ ios: "padding", android: undefined })}
      >
        <View style={styles.appHeader}>
          <View>
            <Text style={styles.headerTitle}>Welcome, {user.student_name}</Text>
            <Text style={styles.headerSubtitle}>Plan smart, focus deep, revise better.</Text>
          </View>
          <View style={styles.headerBadge}>
            <Ionicons name="sparkles-outline" size={18} color="#7C3AED" />
            <Text style={styles.headerBadgeText}>{rewards?.points ?? 0}</Text>
          </View>
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <ScrollView key={activeTab} contentContainerStyle={styles.mainScrollContent}>
          {activeTab === "home" && renderHome()}
          {activeTab === "plan" && renderPlan()}
          {activeTab === "focus" && renderFocus()}
          {activeTab === "progress" && renderProgress()}
          {activeTab === "parent" && renderParent()}
        </ScrollView>

        {loading ? (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="small" color="#FFFFFF" />
          </View>
        ) : null}

        <View style={styles.bottomTabBar}>
          {TABS.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <Pressable
                testID={`tab_${tab.key}`}
                key={tab.key}
                style={styles.tabButton}
                onPress={() => handleTabPress(tab.key)}
                hitSlop={6}
              >
                <Ionicons name={tab.icon} size={20} color={active ? "#7C3AED" : "#64748B"} />
                <Text style={[styles.tabLabel, active ? styles.tabLabelActive : null]}>{tab.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: "#F8FAFC",
  },
  loaderContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F8FAFC",
  },
  screenContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 32,
    gap: 16,
  },
  appHeader: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: "#0F172A",
  },
  headerSubtitle: {
    marginTop: 4,
    fontSize: 14,
    color: "#64748B",
  },
  headerBadge: {
    minWidth: 64,
    height: 44,
    borderRadius: 999,
    backgroundColor: "#F5F3FF",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    flexDirection: "row",
    gap: 6,
  },
  headerBadgeText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#7C3AED",
  },
  heroCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 10,
  },
  title: {
    fontSize: 30,
    fontWeight: "800",
    color: "#0F172A",
  },
  subtitle: {
    fontSize: 16,
    color: "#475569",
    lineHeight: 24,
  },
  helperText: {
    fontSize: 12,
    color: "#94A3B8",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    padding: 18,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 10,
  },
  label: {
    fontSize: 13,
    fontWeight: "700",
    color: "#475569",
    marginTop: 4,
  },
  input: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    paddingHorizontal: 14,
    color: "#0F172A",
    backgroundColor: "#F8FAFC",
    fontSize: 16,
  },
  primaryButton: {
    minHeight: 48,
    borderRadius: 999,
    backgroundColor: "#7C3AED",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    marginTop: 6,
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  secondaryButton: {
    minHeight: 48,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    backgroundColor: "#FFFFFF",
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#334155",
  },
  disabledButton: {
    opacity: 0.55,
  },
  errorBox: {
    marginHorizontal: 20,
    marginTop: 10,
    backgroundColor: "#FEF2F2",
    borderColor: "#FCA5A5",
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  errorText: {
    fontSize: 13,
    color: "#B91C1C",
    lineHeight: 18,
  },
  tabView: {
    gap: 16,
  },
  mainScrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 120,
    gap: 16,
  },
  row: {
    flexDirection: "row",
    gap: 12,
  },
  statCard: {
    flex: 1,
    borderRadius: 20,
    padding: 16,
    minHeight: 110,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    justifyContent: "space-between",
  },
  violetSurface: {
    backgroundColor: "#F5F3FF",
  },
  amberSurface: {
    backgroundColor: "#FFFBEB",
  },
  successSurface: {
    backgroundColor: "#ECFDF5",
  },
  blueSurface: {
    backgroundColor: "#EFF6FF",
  },
  statTitle: {
    fontSize: 12,
    color: "#475569",
    fontWeight: "700",
  },
  statValue: {
    fontSize: 28,
    color: "#0F172A",
    fontWeight: "800",
  },
  statMeta: {
    fontSize: 12,
    color: "#64748B",
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0F172A",
  },
  bodyText: {
    fontSize: 15,
    lineHeight: 22,
    color: "#475569",
  },
  habitRow: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  habitDone: {
    backgroundColor: "#ECFDF5",
    borderColor: "#6EE7B7",
  },
  habitText: {
    flex: 1,
    fontSize: 15,
    color: "#0F172A",
    fontWeight: "600",
    paddingRight: 12,
  },
  badgesWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  badgeChip: {
    borderRadius: 999,
    backgroundColor: "#F5F3FF",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#DDD6FE",
  },
  badgeChipText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#5B21B6",
  },
  horizontalList: {
    marginVertical: 4,
  },
  subjectChip: {
    minHeight: 44,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    marginRight: 10,
  },
  subjectChipActive: {
    backgroundColor: "#F5F3FF",
    borderColor: "#7C3AED",
  },
  subjectChipText: {
    color: "#334155",
    fontSize: 14,
    fontWeight: "700",
  },
  taskCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 14,
    gap: 6,
  },
  taskTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  taskTitle: {
    flex: 1,
    fontSize: 15,
    color: "#0F172A",
    fontWeight: "700",
  },
  taskMeta: {
    fontSize: 12,
    color: "#64748B",
  },
  listTile: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 12,
    gap: 4,
  },
  listTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#0F172A",
  },
  listSub: {
    fontSize: 13,
    color: "#64748B",
    lineHeight: 18,
  },
  explainBox: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
    padding: 12,
    gap: 6,
  },
  memoryText: {
    marginTop: 4,
    fontSize: 14,
    color: "#1E40AF",
    fontWeight: "600",
  },
  focusContainer: {
    backgroundColor: "#0F172A",
    borderRadius: 24,
    padding: 20,
    gap: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
  },
  focusTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#F8FAFC",
  },
  timerCircle: {
    width: 220,
    height: 220,
    borderRadius: 110,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 10,
    borderColor: "#F59E0B",
    backgroundColor: "#1E293B",
  },
  timerText: {
    fontSize: 42,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  timerControls: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 14,
    marginTop: 4,
  },
  timerButton: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#F8FAFC",
    alignItems: "center",
    justifyContent: "center",
  },
  progressBarTrack: {
    width: "100%",
    height: 12,
    borderRadius: 999,
    backgroundColor: "#E2E8F0",
    overflow: "hidden",
  },
  progressBarFill: {
    height: 12,
    borderRadius: 999,
    backgroundColor: "#7C3AED",
  },
  weekRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  weekLabel: {
    width: 58,
    fontSize: 12,
    color: "#475569",
    fontWeight: "600",
  },
  weekBarTrack: {
    flex: 1,
    height: 10,
    borderRadius: 999,
    backgroundColor: "#E2E8F0",
    overflow: "hidden",
  },
  weekBarFill: {
    height: 10,
    borderRadius: 999,
    backgroundColor: "#10B981",
  },
  weekValue: {
    width: 24,
    textAlign: "right",
    fontSize: 12,
    color: "#334155",
    fontWeight: "700",
  },
  bottomTabBar: {
    minHeight: 66,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    paddingHorizontal: 4,
    marginHorizontal: 16,
    marginBottom: 18,
    marginTop: 8,
  },
  tabButton: {
    minWidth: 52,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    borderRadius: 12,
    paddingHorizontal: 6,
  },
  tabLabel: {
    fontSize: 11,
    color: "#64748B",
    fontWeight: "600",
  },
  tabLabelActive: {
    color: "#7C3AED",
  },
  loadingOverlay: {
    position: "absolute",
    top: 82,
    right: 20,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#7C3AED",
    alignItems: "center",
    justifyContent: "center",
  },
});
