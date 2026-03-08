import uuid
import pytest


# Core regression flows: onboarding, planning, task/focus rewards, habits, revision, explain, dashboards
class TestSmartStudyCompanionAPI:
    @pytest.fixture(autouse=True)
    def setup_entities(self, api_client, base_url):
        self.created_user_id = None
        self.created_subject_id = None
        self.created_chapter_id = None
        self.created_habit_id = None
        self.completed_task_id = None
        self.pending_task_id = None
        self.revision_task_id = None
        self.base_url = base_url
        self.api_client = api_client
        yield

        if self.created_user_id:
            uid = self.created_user_id
            for col in ['tasks', 'chapters', 'subjects', 'habits', 'focus_sessions', 'users']:
                api_client.delete(f"{base_url}/api/test/cleanup/{col}/{uid}")

    def test_01_root_health(self):
        response = self.api_client.get(f"{self.base_url}/api/")
        assert response.status_code == 200
        assert response.json().get('message') == 'Smart Study Companion API'

    def test_02_onboarding_creates_profile(self):
        payload = {
            'student_name': f'TEST_Student_{uuid.uuid4().hex[:6]}',
            'grade_level': 'Grade 8',
            'parent_name': 'TEST_Parent'
        }
        response = self.api_client.post(f"{self.base_url}/api/onboarding", json=payload)
        assert response.status_code == 200

        data = response.json()
        self.created_user_id = data['id']
        assert data['student_name'] == payload['student_name']

        get_user = self.api_client.get(f"{self.base_url}/api/users/{self.created_user_id}")
        assert get_user.status_code == 200
        assert get_user.json()['grade_level'] == 'Grade 8'

    def test_03_add_subject_and_chapter(self):
        self.test_02_onboarding_creates_profile()

        subject_payload = {
            'user_id': self.created_user_id,
            'name': 'TEST_Math',
            'exam_date': '2026-04-01T00:00:00+00:00',
            'color': '#7C3AED'
        }
        subject_resp = self.api_client.post(f"{self.base_url}/api/subjects", json=subject_payload)
        assert subject_resp.status_code == 200
        subject_data = subject_resp.json()
        self.created_subject_id = subject_data['id']
        assert subject_data['name'] == 'TEST_Math'

        chapter_payload = {
            'user_id': self.created_user_id,
            'subject_id': self.created_subject_id,
            'title': 'TEST_Algebra Basics',
            'total_units': 4
        }
        chapter_resp = self.api_client.post(f"{self.base_url}/api/chapters", json=chapter_payload)
        assert chapter_resp.status_code == 200
        chapter_data = chapter_resp.json()
        self.created_chapter_id = chapter_data['id']
        assert chapter_data['title'] == 'TEST_Algebra Basics'

        list_subjects = self.api_client.get(f"{self.base_url}/api/subjects/{self.created_user_id}")
        assert any(item['id'] == self.created_subject_id for item in list_subjects.json())

        list_chapters = self.api_client.get(f"{self.base_url}/api/chapters/{self.created_user_id}")
        assert any(item['id'] == self.created_chapter_id for item in list_chapters.json())

    def test_04_schedule_generation_and_daily_tasks(self):
        self.test_03_add_subject_and_chapter()

        schedule_payload = {
            'user_id': self.created_user_id,
            'daily_minutes': 90,
            'days': 14
        }
        response = self.api_client.post(f"{self.base_url}/api/schedule/generate", json=schedule_payload)
        assert response.status_code == 200
        data = response.json()
        assert data['summary']['total_tasks'] > 0

        first_task = data['tasks'][0]
        self.pending_task_id = first_task['id']

        daily = self.api_client.get(
            f"{self.base_url}/api/tasks/daily/{self.created_user_id}?date={first_task['planned_date']}"
        )
        assert daily.status_code == 200
        assert any(task['id'] == self.pending_task_id for task in daily.json())

    def test_05_complete_task_updates_rewards(self):
        self.test_04_schedule_generation_and_daily_tasks()

        before_rewards = self.api_client.get(f"{self.base_url}/api/rewards/{self.created_user_id}")
        assert before_rewards.status_code == 200
        before_points = before_rewards.json()['points']

        complete = self.api_client.post(
            f"{self.base_url}/api/tasks/{self.pending_task_id}/complete",
            json={'user_id': self.created_user_id}
        )
        assert complete.status_code == 200

        after_rewards = self.api_client.get(f"{self.base_url}/api/rewards/{self.created_user_id}")
        assert after_rewards.status_code == 200
        assert after_rewards.json()['points'] >= before_points + 12

        self.completed_task_id = self.pending_task_id

    def test_06_focus_session_save_updates_rewards(self):
        self.test_02_onboarding_creates_profile()

        before_rewards = self.api_client.get(f"{self.base_url}/api/rewards/{self.created_user_id}")
        assert before_rewards.status_code == 200
        before_focus = before_rewards.json()['focus_minutes_total']

        payload = {
            'user_id': self.created_user_id,
            'minutes': 25,
            'task_id': None
        }
        response = self.api_client.post(f"{self.base_url}/api/focus/complete", json=payload)
        assert response.status_code == 200
        assert response.json()['message'] == 'Focus session saved'

        after_rewards = self.api_client.get(f"{self.base_url}/api/rewards/{self.created_user_id}")
        assert after_rewards.status_code == 200
        assert after_rewards.json()['focus_minutes_total'] == before_focus + 25

    def test_07_habit_create_and_toggle(self):
        self.test_02_onboarding_creates_profile()

        create = self.api_client.post(
            f"{self.base_url}/api/habits",
            json={'user_id': self.created_user_id, 'title': 'TEST_Daily Reading'}
        )
        assert create.status_code == 200
        habit = create.json()
        self.created_habit_id = habit['id']

        toggle = self.api_client.post(f"{self.base_url}/api/habits/{self.created_habit_id}/toggle", json={})
        assert toggle.status_code == 200

        habits = self.api_client.get(f"{self.base_url}/api/habits/{self.created_user_id}")
        assert habits.status_code == 200
        created_habit = next(item for item in habits.json() if item['id'] == self.created_habit_id)
        assert len(created_habit['completed_dates']) == 1

    def test_08_revision_suggestion_generation(self):
        self.test_05_complete_task_updates_rewards()

        response = self.api_client.post(
            f"{self.base_url}/api/revision/suggest",
            json={'user_id': self.created_user_id}
        )
        assert response.status_code == 200
        body = response.json()
        assert 'suggestions' in body
        assert len(body['suggestions']) >= 1
        self.revision_task_id = body['suggestions'][0]['task_id']

    def test_09_concept_explanation_endpoint(self):
        payload = {'topic': 'Photosynthesis', 'grade_level': 'Grade 8'}
        response = self.api_client.post(f"{self.base_url}/api/ai/explain", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert isinstance(data.get('simple_explanation'), str)
        assert isinstance(data.get('key_points'), list)

    def test_10_progress_and_parent_dashboard(self):
        self.test_05_complete_task_updates_rewards()
        self.test_07_habit_create_and_toggle()

        progress = self.api_client.get(f"{self.base_url}/api/progress/{self.created_user_id}")
        assert progress.status_code == 200
        progress_data = progress.json()
        assert 'overall' in progress_data and 'completion_rate' in progress_data['overall']

        parent = self.api_client.get(f"{self.base_url}/api/parent/dashboard/{self.created_user_id}")
        assert parent.status_code == 200
        parent_data = parent.json()
        assert parent_data['student_name'].startswith('TEST_Student_')
