import { DefaultWorkspaceManager, LangiumDocument, LangiumSharedCoreServices, URI, WorkspaceFolder } from 'langium';
import path from 'path';
import * as fs from 'fs/promises';

export class EvoalWorkspaceManager extends DefaultWorkspaceManager {

    constructor(services: LangiumSharedCoreServices) {
        super(services);
        //const config:vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration('evoal');
        //this.definitions_path = config.get<string>('home') + "/definitions";
    }

    protected override async loadAdditionalDocuments(folders: WorkspaceFolder[], _collector: (document: LangiumDocument) => void) {
        console.log("Adding definitions folder in loadAdditionalDocuments.");
        const definitionsPath = "/Users/laurenpaul/Documents/dfki/evoal-core/evoal/definitionsMISTAKE";
        try {
            const stat = await fs.stat(definitionsPath);
            if (!stat.isDirectory()) {
                console.log("Provided definitions path was not a directory. No additional files loaded.")
                return; 
            }
            folders.push({
                name: 'definitions-folder',
                uri: URI.file(path.resolve(definitionsPath)).toString()
            });
        } catch {
            console.log("Definitions file path does not exist. No additional files loaded.")
            return;
        }
    }

}

