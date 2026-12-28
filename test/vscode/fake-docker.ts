/**
 * A Docker for the tests in VS Code, which `evoal.docker.command` names: it runs the commands of a
 *   container on the host, so that an installation of the temporary folder is the installation of an
 *   image. Each image is a tag of `images.json` in its folder with the `EVOAL_HOME` and the version of
 *   EvoAl that `docker image inspect` gives. It writes each call into `calls.txt`, one line of JSON each,
 *   and the `processId` of the `initialize` of a language server that it starts into `process-ids.txt`.
 *
 * Usage: fake-docker <folder of images.json> <arguments of docker>
 */
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The id of the image that each container of the fake runs. */
const IMAGE_PREFIX = 'sha256:fake-';

/** What the fake knows about an image. */
interface FakeImage {
    readonly home: string;
    readonly version: string;
}

const [folder, ...args] = process.argv.slice(2);
const images = JSON.parse(readFileSync(join(folder, 'images.json'), 'utf-8')) as Record<string, FakeImage>;
appendFileSync(join(folder, 'calls.txt'), `${JSON.stringify(args)}\n`);

switch(args[0]) {
    case 'version':
        console.log('29.0.0-fake');
        break;
    case 'image':
        inspect(args[args.length - 1]);
        break;
    case 'pull':
        fail(`Error response from daemon: manifest for ${args[1]} not found: manifest unknown`);
        break;
    case 'run':
        run(args.slice(1));
        break;
    case 'exec':
        exec(args.slice(1));
        break;
    case 'port':
        console.log('127.0.0.1:55001');
        break;
    case 'stop':
        // the container of a run ends with the client, which gets the signal as well
        break;
    case 'rm':
        for(const id of args.slice(1).filter(arg => !arg.startsWith('-'))) {
            rmSync(join(folder, `${id}.container`), { force: true });
        }
        break;
    case 'ps':
        break;
    default:
        fail(`The fake Docker does not know the command ${args[0]}.`);
}

function fail(message: string): never {
    console.error(message);
    process.exit(1);
}

/**
 * Prints what `docker image inspect --format '{{json .}}'` prints for an image of `images.json`.
 */
function inspect(reference: string): void {
    const image = images[reference];
    if(image === undefined) {
        fail(`Error: No such image: ${reference}`);
    }

    console.log(JSON.stringify({
        Id: `${IMAGE_PREFIX}${reference}`,
        Architecture: process.arch === 'x64' ? 'amd64' : process.arch,
        RepoDigests: [],
        Config: {
            Env: [`EVOAL_HOME=${image.home}`],
            Labels: { 'org.opencontainers.image.version': image.version, 'org.opencontainers.image.revision': 'fake' }
        }
    }));
}

/**
 * `docker run`: a detached container only notes its image, a run runs its program on the host, in its
 *   working folder and with its variables.
 */
function run(options: readonly string[]): void {
    const environment: Record<string, string> = { ...process.env as Record<string, string> };
    let workdir = process.cwd();
    let detached = false;
    let i = 0;
    for(; i < options.length && options[i].startsWith('-'); i++) {
        const option = options[i];
        if(option === '--detach') {
            detached = true;
        } else if(option === '--env') {
            const [key, ...value] = options[++i].split('=');
            environment[key] = value.join('=');
        } else if(option === '--workdir') {
            workdir = options[++i];
        } else if(!['--rm', '--init'].includes(option)) {
            // an option with a value, e.g. --name or --mount
            i++;
        }
    }

    const [image, program, ...programArgs] = options.slice(i);
    if(detached) {
        const id = `container-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        writeFileSync(join(folder, `${id}.container`), image);
        console.log(id);
        return;
    }

    const child = spawn(program, programArgs, { cwd: workdir, env: environment, stdio: 'inherit' });
    // the client of Docker forwards the signal to the container
    process.on('SIGTERM', () => child.kill('SIGTERM'));
    child.on('exit', code => process.exit(code ?? 1));
}

/**
 * `docker exec`: runs the command on the host. The language server gets a proxy that notes the
 *   `processId` of its `initialize`.
 */
function exec(options: readonly string[]): void {
    const rest = options[0] === '--interactive' ? options.slice(1) : options;
    const [container, program, ...programArgs] = rest;
    if(!existsSync(join(folder, `${container}.container`))) {
        fail(`Error response from daemon: No such container: ${container}`);
    }

    const isServer = programArgs.includes('--stdio');
    const child = spawn(program, programArgs, { stdio: [isServer ? 'pipe' : 'inherit', 'inherit', 'inherit'] });
    if(isServer) {
        let isNoted = false;
        process.stdin.on('data', (chunk: Buffer) => {
            if(!isNoted) {
                const match = /"processId":(null|\d+)/.exec(chunk.toString('utf-8'));
                if(match !== null) {
                    appendFileSync(join(folder, 'process-ids.txt'), `${match[1]}\n`);
                    isNoted = true;
                }
            }

            child.stdin?.write(chunk);
        });
        process.stdin.on('end', () => child.stdin?.end());
    }

    child.on('exit', code => process.exit(code ?? 1));
}
