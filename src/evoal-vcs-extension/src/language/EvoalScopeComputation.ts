import {
    AstNode,
    AstNodeDescription,
    DefaultScopeComputation,
    LangiumDocument,
    AstUtils
} from "langium";
import {
    isConstantDefinition,
    isDataDescription,
    isDataDescriptionModule,
    isDataTypeDefinition,
    isDefinitionModule,
    isEnumDefinition,
    isEnumLiteralDefinition,
    isFunctionDefinition,
    isProblemInstance,
    isTypeDefinition,
} from './generated/ast.js';
import { CancellationToken } from "vscode-languageclient";
import { EvoalDSLsServices } from "./evoal-dsls-module.js";

export class EvoalScopeComputation extends DefaultScopeComputation {
    constructor(protected readonly services: EvoalDSLsServices) {
        super(services);
    }

    override async collectExportedSymbols(
        document: LangiumDocument<AstNode>,
        cancelToken?: CancellationToken,
    ): Promise<AstNodeDescription[]> {
        const exportedDescriptions: AstNodeDescription[] = [];

        console.log("[EvoalScopeComputation] Calculating exported symbols of " + document.uri);

        for (const childNode of AstUtils.streamAllContents(document.parseResult.value)) {
            if (
                isTypeDefinition(childNode) ||
                isConstantDefinition(childNode) ||
                isFunctionDefinition(childNode) ||
                isDataDescription(childNode) ||
                isProblemInstance(childNode) ||
                isDataTypeDefinition(childNode) ||
                isEnumDefinition(childNode) ||
                isEnumLiteralDefinition(childNode)
            ) {
                const name = this.nameProvider.getName(childNode) ?? (childNode as any).name;
                const fullyQualifiedName = this.getQualifiedName(childNode, name);

                console.log("[EvoalScopeComputation]   exporting ", this.nameProvider.getName(childNode), " as ", fullyQualifiedName);
                exportedDescriptions.push(
                    this.descriptions.createDescription(childNode, fullyQualifiedName, document)
                );
            }
        }

        return exportedDescriptions;
    }

    /**
     * Builds the fully qualified name for a node by prepending parent module/enum names.
     *
     * EnumDefinition nodes are skipped as parents because the enum name is
     * already incorporated at the literal level by the NameProvider.
     */
    private getQualifiedName(node: AstNode, name: string | undefined): string {
        let parent: AstNode | undefined = node.$container;

        while (
            isEnumDefinition(parent) ||
            isTypeDefinition(parent) ||
            isDefinitionModule(parent) ||
            isDataDescriptionModule(parent)
        ) {
            // Skip enum containers – their name is already part of the literal name
            if (!isEnumDefinition(parent)) {
                name = `${(parent as any).name}.${name}`;
            }
            parent = parent.$container;
        }

        return name ?? '';
    }
}
