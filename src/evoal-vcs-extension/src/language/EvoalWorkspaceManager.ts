import {DefaultWorkspaceManager, LangiumDocument, LangiumSharedCoreServices, URI, WorkspaceFolder} from 'langium';
import path from 'path';
import * as vscode from 'vscode';

export class EvoalWorkspaceManager extends DefaultWorkspaceManager {

    //path to home + definitions
    definitions_path:string = "";

    constructor(services: LangiumSharedCoreServices) {
        super(services);
        const config:vscode.WorkspaceConfiguration = vscode.workspace.getConfiguration('evoal');
        this.definitions_path = config.get<string>('home') + "/definitions";
    }

    /**
     * adds EvoAl Home definitions folder (currently hardcoded!) to list of workspace folders.
     * They should then be traversed in the perform startup method...
     * @param folders list of workspace folders to be traversed
     * @param _collector 
     */
    protected override async loadAdditionalDocuments(folders: WorkspaceFolder[],
         _collector: (document: LangiumDocument) => void) {
        console.log("in workspace manager, adding definitions folder in load additional documents.");
        folders.push({
            name: 'definitions-folder',
            uri: URI.file(path.resolve(this.definitions_path)).toString()
        });
    }
}
