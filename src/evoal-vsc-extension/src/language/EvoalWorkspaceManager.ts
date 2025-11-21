import {DefaultWorkspaceManager, LangiumDocument, LangiumSharedCoreServices, URI, WorkspaceFolder} from 'langium';
import path from 'path';

export class EvoalWorkspaceManager extends DefaultWorkspaceManager {

    //TODO fix hardcoded path
    static definitions_path:string = "/Users/laurenpaul/Documents/dfki/evoal-core/evoal/definitions";

    constructor(services: LangiumSharedCoreServices) {
        super(services);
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
            uri: URI.file(path.resolve(EvoalWorkspaceManager.definitions_path)).toString()
        });
    }
}
