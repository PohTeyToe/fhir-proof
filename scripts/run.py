"""Launch the Java application. Start isolated fixture servers only for local runs."""
from contextlib import contextmanager
import os
from pathlib import Path
import subprocess
import sys
import threading

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "bench"))
import fixture


@contextmanager
def serving(planted):
    with fixture.server(planted) as http:
        thread = threading.Thread(target=http.serve_forever, daemon=True)
        thread.start()
        try:
            yield http.server_port
        finally:
            http.shutdown()
            thread.join()


def run(mode, port=0):
    command = ["java", "-jar", "target/fhir-proof-1.0.0.jar", "--mode=" + mode]
    env = dict(os.environ, FIXTURE_PORT=str(port))
    if mode != "plan":
        for key in ["OPENAI_API_KEY", "ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"]:
            env.pop(key, None)
    subprocess.run(command, env=env, check=True)


if __name__ == "__main__":
    match sys.argv[1:]:
        case ["plan"]:
            with serving(False) as port:
                run("plan", port)
        case ["benchmark"]:
            for mode in ("clean", "planted"):
                with serving(mode == "planted") as port:
                    run(mode, port)
            subprocess.run([sys.executable, "bench/score.py"], check=True)
        case ["public"]:
            run("public")
        case _:
            raise SystemExit("Choose plan, benchmark or public")
