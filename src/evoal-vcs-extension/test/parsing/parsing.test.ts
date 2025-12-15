import { beforeAll, describe, test } from "vitest";
import { EmptyFileSystem, type LangiumDocument } from "langium";
import { parseHelper } from "langium/test";
import { createEvoalDSLsServices } from "../../src/language/evoal-dsls-module.js";
import { Definition, DefinitionModule } from "../../src/language/generated/ast.js";

let services: ReturnType<typeof createEvoalDSLsServices>;
let parse:    ReturnType<typeof parseHelper<DefinitionModule>>;
let document: LangiumDocument<DefinitionModule> | undefined;

const grammarServices = createEvoalDSLsServices(EmptyFileSystem).Definition;
const tokenBuilder = grammarServices.parser.TokenBuilder;

beforeAll(async () => {
    services = createEvoalDSLsServices(EmptyFileSystem);
    parse = parseHelper<DefinitionModule>(services.Definition);
    const text = `
            import "definitions" from 'de.evoal.core.constraints';

            module de.evoal.optimisation.core {
                
                /**
                 * Abstract base type for initial population strategies.
                 */
                abstract type 'initial-population' {}
                

                /**
                * reads candidate from file and uses this candidate
                * as the starting point.
                */
                type 'specify-candidates' extends 'initial-population' {
                    'candidate-file' : optional string;

                    'candidate-list': optional array instance candidate;

                    //determines order of candidates read from file. Random (default) or linear.
                    'random': boolean := true;
                }
            }
        `
    
    const parseResult = await parseHelper<DefinitionModule>(grammarServices)(text);
    const grammar = parseResult.parseResult.value.types[1].attributes; // This is your DefinitionModule
    console.log(grammar)
    console.log(parseResult.parseResult.parserErrors);
    //const tokens = tokenBuilder.buildTokens(grammar);
    // activate the following if your linking test requires elements from a built-in library, for example
    // await services.shared.workspace.WorkspaceManager.initializeWorkspace([]);
});

describe('Parsing tests', () => {

    test.only('parse simple model', async () => {
        document = await parse(`
            import "definitions" from 'de.evoal.core.constraints';

            module de.evoal.optimisation.core {
                
                /**
                 * Abstract base type for initial population strategies.
                 */
                abstract type 'initial-population' {}
                

                /**
                * reads candidate from file and uses this candidate
                * as the starting point.
                */
                type 'specify-candidates' extends 'initial-population' {
                    'candidate-file' : optional string;

                    'candidate-list': optional array instance candidate;

                    //determines order of candidates read from file. Random (default) or linear.
                    'random': boolean := true;
                }
        `);

        // check for absence of parser errors the classic way:
        //  deactivated, find a much more human readable way below!
        // expect(document.parseResult.parserErrors).toHaveLength(0);

        //console.log(document.parseResult)
    });
});
