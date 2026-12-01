"""Native tools avoid instruction messages; legacy clients retain task context."""
import unittest
from types import SimpleNamespace

from agent_orchestrator.secret_instructions import instructions
from agent_orchestrator.task_runner import TaskRunner


class SecretInstructionTests(unittest.TestCase):
    def test_workflow_initial_and_step_prompts_keep_task_without_guidance_message(self):
        runner = object.__new__(TaskRunner)
        runner.task = SimpleNamespace(completion_criteria='verify result', important_notes='keep model')
        for steps, expected in (([], 'real task'), ([SimpleNamespace(prompt='first step')], 'first step')):
            prompt = runner._build_prompt('real task', 'skill instructions', 0, steps)
            self.assertNotIn(instructions(), prompt)
            for text in (expected, 'verify result', 'keep model', 'skill instructions'):
                self.assertIn(text, prompt)

    def test_guidance_keeps_approval_and_host_boundary_explicit(self):
        text = instructions()
        for value in ('siling secret request --name', 'siling secret requests',
                      'do not approve it yourself', 'NOT the existing terminal/SSH shell',
                      'stdout/stderr are withheld', 'not a task'):
            self.assertIn(value, text)

    def test_legacy_cursor_workflow_receives_fallback_with_task(self):
        runner = object.__new__(TaskRunner)
        runner.task = SimpleNamespace(completion_criteria='', important_notes='')
        runner.secret_fallback = instructions()
        prompt = runner._build_prompt('real task', '', 0, [])
        self.assertEqual(prompt.count(instructions()), 1)
        self.assertTrue(prompt.endswith('real task'))
