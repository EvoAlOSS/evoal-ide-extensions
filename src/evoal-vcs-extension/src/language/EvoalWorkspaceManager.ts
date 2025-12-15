import { DefaultWorkspaceManager, LangiumDocument, LangiumSharedCoreServices, URI, WorkspaceFolder } from 'langium';
import path from 'path';

export class EvoalWorkspaceManager extends DefaultWorkspaceManager {

    constructor(services: LangiumSharedCoreServices) {
        super(services);
        //const config:vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration('evoal');
        //this.definitions_path = config.get<string>('home') + "/definitions";
    }

    protected override async loadAdditionalDocuments(folders: WorkspaceFolder[], _collector: (document: LangiumDocument) => void) {
        console.log("Adding definitions folder in loadAdditionalDocuments.");   
        const definitionsPath = "/Users/laurenpaul/Documents/dfki/evoal-core/evoal/definitions"
        folders.push({
            name: 'definitions-folder',
            uri: URI.file(path.resolve(definitionsPath)).toString()
        });
    }
}

